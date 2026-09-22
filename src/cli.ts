#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { lstatSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { globalConfigPath, initConfig, loadConfig, setGlobalCow } from "./config";
import { discover } from "./git";
import { createWorktree, removeWorktree, selectWorktree } from "./worktree";
import { version } from "../package.json";
import { commandOptions, complete, completionScript } from "./completion";

const help = `ww — local Git worktrees with independent extras

Usage:
  ww create <branch> [--from <ref>]
  ww list
  ww path <branch>
  ww remove <branch> [--force]
  ww config init [--global | --project]
  ww config set --global cow <true|false>
  ww completions <bash|zsh|fish>
  ww --help
  ww --version

Use -- before a positional argument that starts with a dash.
Copy-on-write is strict by default. Configuration: ww.toml and $XDG_CONFIG_HOME/ww/ww.toml.
Completion supports Bash 5.3+, Zsh 5.9+, and Fish 4.1+. Load the generated definitions explicitly.
Completion suggests valid command choices and current local Git names. It never fetches or changes directories.
Fish considers only context through the current token. See README.md for activation and scope limits.
`;
class UsageError extends Error {}
async function promptConfigScope(): Promise<"global" | "project"> {
	if (!process.stdin.isTTY || !process.stderr.isTTY)
		throw new UsageError("Scope requires an interactive terminal. Use --global or --project.");
	const defaultScope = lstatSync(globalConfigPath(), { throwIfNoEntry: false }) ? "project" : "global";
	const terminal = createInterface({ input: process.stdin, output: process.stderr });
	const controller = new AbortController();
	terminal.once("SIGINT", () => controller.abort());
	terminal.once("close", () => controller.abort());
	try {
		while (true) {
			const answer = (
				await terminal.question(`Configuration scope (global/project) [${defaultScope}]: `, {
					signal: controller.signal,
				})
			)
				.trim()
				.toLowerCase();
			if (!answer) return defaultScope;
			if (answer === "global" || answer === "g") return "global";
			if (answer === "project" || answer === "p") return "project";
			console.error("Enter global or project, or push Enter to accept the default.");
		}
	} catch (error) {
		if (controller.signal.aborted) throw new Error("Configuration initialization canceled.");
		throw error;
	} finally {
		terminal.close();
	}
}
async function main(): Promise<void> {
	const request = process.argv.slice(2);
	if (request[0] === "__complete") {
		if (!/^\d+$/.test(request[1] ?? "") || request[2] !== "--") return;
		const candidates = complete(request.slice(3), Number(request[1]));
		if (candidates.length) process.stdout.write(`${candidates.join("\n")}\n`);
		return;
	}
	const parsed = (() => {
		try {
			return parseArgs({
				args: process.argv.slice(2),
				allowPositionals: true,
				strict: true,
				tokens: true,
				options: {
					from: { type: "string" },
					force: { type: "boolean" },
					global: { type: "boolean" },
					project: { type: "boolean" },
					help: { type: "boolean" },
					version: { type: "boolean" },
				},
			});
		} catch (error) {
			throw new UsageError(String(error));
		}
	})();
	const seen = new Set<string>();
	for (const token of parsed.tokens || [])
		if (token.kind === "option") {
			if (seen.has(token.name)) throw new UsageError(`Duplicate option: --${token.name}`);
			seen.add(token.name);
		}
	const args = parsed.positionals;
	const command = args[0];
	if (parsed.values.help && args.length === 0 && seen.size === 1) {
		console.log(help);
		return;
	}
	if (parsed.values.version && args.length === 0 && seen.size === 1) {
		console.log(version);
		return;
	}
	const allowed = commandOptions;
	if (!command || !Object.hasOwn(allowed, command) || [...seen].some(option => !allowed[command].includes(option)))
		throw new UsageError("Invalid command or option. Run ww --help.");
	if (command === "completions") {
		const script = args.length === 2 ? completionScript(args[1]) : undefined;
		if (script === undefined) throw new UsageError("Usage: ww completions <bash|zsh|fish>");
		process.stdout.write(script);
		return;
	}
	if (command === "config") {
		if (args[1] === "init") {
			const global = seen.has("global"),
				project = seen.has("project");
			if (
				args.length !== 2 ||
				(global && project) ||
				(global && parsed.values.global !== true) ||
				(project && parsed.values.project !== true)
			)
				throw new UsageError("Usage: ww config init [--global | --project]");
			const scope = global ? "global" : project ? "project" : await promptConfigScope();
			const target = initConfig(scope === "project" ? discover().source : undefined);
			console.error(`Created configuration: ${target}`);
			return;
		}
		if (
			args.length !== 4 ||
			args[1] !== "set" ||
			args[2] !== "cow" ||
			!["true", "false"].includes(args[3]) ||
			!parsed.values.global ||
			seen.has("project")
		)
			throw new UsageError("Usage: ww config set --global cow <true|false>");
		console.error(`Updated global configuration: ${setGlobalCow(args[3] === "true")}`);
		return;
	}
	if (args.length !== (command === "list" ? 1 : 2))
		throw new UsageError(`Invalid arguments for ${command}. Run ww --help.`);
	const repo = discover();
	switch (command) {
		case "create":
			console.log(createWorktree(repo, args[1], parsed.values.from as string | undefined, loadConfig(repo.source)));
			break;
		case "list":
			console.log("CURRENT  BRANCH / STATE  PATH");
			for (const w of repo.worktrees)
				console.log(
					`${w.current ? "*" : " "}  ${w.branch || "(detached)"}${w.locked ? " [locked]" : ""}${w.prunable ? " [prunable]" : ""}  ${w.path}`,
				);
			break;
		case "path":
			console.log(selectWorktree(repo, args[1]).path);
			break;
		case "remove":
			removeWorktree(repo, args[1], parsed.values.force === true);
			console.error(`Removed worktree for ${args[1]}; branch retained.`);
			break;
	}
}
try {
	await main();
} catch (error) {
	console.error(
		error instanceof UsageError && process.argv[2] === "completions"
			? "Usage: ww completions <bash|zsh|fish>"
			: error instanceof Error
				? error.message
				: String(error),
	);
	process.exitCode = error instanceof UsageError ? 2 : 1;
}
