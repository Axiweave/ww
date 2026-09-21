#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { initConfig, loadConfig, setGlobalCow } from "./config";
import { discover } from "./git";
import { createWorktree, removeWorktree, selectWorktree } from "./worktree";
import { version } from "../package.json";

const help = `ww — local Git worktrees with independent extras

Usage:
  ww create <branch> [--from <ref>]
  ww list
  ww path <branch>
  ww remove <branch> [--force]
  ww config init --global
  ww config init --project
  ww config set --global cow <true|false>
  ww --help
  ww --version

Use -- before a positional argument that starts with a dash.
Copy-on-write is strict by default. Configuration: ww.toml and $XDG_CONFIG_HOME/ww/ww.toml.
`;
class UsageError extends Error {}
function main(): void {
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
	const allowed: Record<string, string[]> = {
		create: ["from"],
		list: [],
		path: [],
		remove: ["force"],
		config: ["global", "project"],
	};
	if (!command || !Object.hasOwn(allowed, command) || [...seen].some(option => !allowed[command].includes(option)))
		throw new UsageError("Invalid command or option. Run ww --help.");
	if (command === "config") {
		if (args[1] === "init") {
			if (args.length !== 2 || Boolean(parsed.values.global) === Boolean(parsed.values.project))
				throw new UsageError("Usage: ww config init --global | --project");
			const target = initConfig(parsed.values.project ? discover().source : undefined);
			console.error(`Created configuration: ${target}`);
			return;
		}
		if (
			args.length !== 4 ||
			args[1] !== "set" ||
			args[2] !== "cow" ||
			!["true", "false"].includes(args[3]) ||
			!parsed.values.global ||
			parsed.values.project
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
	main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = error instanceof UsageError ? 2 : 1;
}
