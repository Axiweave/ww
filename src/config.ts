import {
	closeSync,
	existsSync,
	fchmodSync,
	fsyncSync,
	linkSync,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	realpathSync,
	renameSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { parseForESLint } from "toml-eslint-parser";

export type EffectiveConfig = {
	worktreePath: string;
	cow: boolean;
	exclude: string[];
	symlink: string[];
	cowSource: string;
	projectPath?: string;
};
export function globalConfigPath(): string {
	const xdg = process.env.XDG_CONFIG_HOME;
	if (xdg && !isAbsolute(xdg)) throw new Error("XDG_CONFIG_HOME must be an absolute path.");
	return join(xdg || join(homedir(), ".config"), "ww", "ww.toml");
}
function parse(text: string, file: string): Record<string, unknown> {
	try {
		return Bun.TOML.parse(text) as Record<string, unknown>;
	} catch (error) {
		throw new Error(`Invalid TOML in ${file}: ${String(error)}`);
	}
}
export function validatePattern(pattern: string): void {
	if (
		!pattern ||
		isAbsolute(pattern) ||
		pattern.includes("\\") ||
		/[![\]{}?]/.test(pattern) ||
		pattern.split("/").some(p => p === ".." || p === ".") ||
		pattern.includes("***")
	)
		throw new Error(`Unsupported copy pattern: ${pattern}`);
}
const patternCache = new Map<string, RegExp>();
function patternRegex(pattern: string): RegExp {
	let compiled = patternCache.get(pattern);
	if (compiled) return compiled;
	validatePattern(pattern);
	const parts = pattern.replace(/\/$/, "").split("/");
	let regex = "^";
	for (let i = 0; i < parts.length; i++) {
		const part = parts[i];
		if (part === "**") regex += i === parts.length - 1 ? ".*" : "(?:[^/]+/)*";
		else regex += part.replace(/[.+^$()|\\]/g, "\\$&").replace(/\*/g, "[^/]*") + (i < parts.length - 1 ? "/" : "");
	}
	compiled = new RegExp(`${regex}$`);
	patternCache.set(pattern, compiled);
	return compiled;
}
export function excluded(path: string, directory: boolean, patterns: string[]): boolean {
	return patterns.some(pattern => {
		const regex = patternRegex(pattern);
		return (directory || !pattern.endsWith("/")) && regex.test(path);
	});
}
export function loadConfig(sourceRoot?: string): EffectiveConfig {
	const result: EffectiveConfig = {
		worktreePath: "~/wt/{{ repo }}/{{ branch | sanitize }}",
		cow: true,
		exclude: [],
		symlink: [],
		cowSource: "default",
	};
	const files = [globalConfigPath(), ...(sourceRoot ? [join(sourceRoot, "ww.toml")] : [])];
	for (const file of files) {
		let text: string;
		try {
			if (!statSync(file).isFile()) throw new Error(`Configuration is not a regular file: ${file}`);
			text = readFileSync(file, "utf8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			try {
				lstatSync(file);
			} catch (missing) {
				if ((missing as NodeJS.ErrnoException).code === "ENOENT") continue;
				throw missing;
			}
			throw new Error(`Dangling configuration link: ${file}`);
		}
		const data = parse(text, file);
		for (const key of Object.keys(data))
			if (!["worktree-path", "cow", "copy"].includes(key))
				console.error(`Warning: unrecognized setting ${key} in ${file}`);
		if (data["worktree-path"] !== undefined) {
			if (typeof data["worktree-path"] !== "string" || !data["worktree-path"].trim())
				throw new Error(`worktree-path must be a nonempty string in ${file}`);
			result.worktreePath = data["worktree-path"];
		}
		if (data.cow !== undefined) {
			if (typeof data.cow !== "boolean") throw new Error(`cow must be a boolean in ${file}`);
			result.cow = data.cow;
			result.cowSource = file;
		}
		if (data.copy !== undefined) {
			if (!data.copy || typeof data.copy !== "object" || Array.isArray(data.copy))
				throw new Error(`copy must be a table in ${file}`);
			const copy = data.copy as Record<string, unknown>;
			for (const key of Object.keys(copy))
				if (key !== "exclude" && key !== "symlink")
					console.error(`Warning: unrecognized setting copy.${key} in ${file}`);
			for (const key of ["exclude", "symlink"] as const) {
				const patterns = copy[key];
				if (patterns === undefined) continue;
				if (!Array.isArray(patterns) || patterns.some(p => typeof p !== "string"))
					throw new Error(`copy.${key} must be an array of strings in ${file}`);
				for (const pattern of patterns as string[]) {
					validatePattern(pattern);
					result[key].push(pattern);
				}
			}
		}
		if (sourceRoot && file === join(sourceRoot, "ww.toml")) result.projectPath = file;
	}
	// Validate expressions before any worktree mutation.
	resolveDestination(result, sourceRoot || process.cwd(), "validation");
	return result;
}
export function resolveDestination(config: EffectiveConfig, repoRoot: string, branch: string): string {
	const values: Record<string, string> = {
		repo: repoRoot.split(sep).filter(Boolean).at(-1) || "",
		repo_path: repoRoot,
		branch,
	};
	let path = config.worktreePath.replace(/{{\s*([^{}]+?)\s*}}/g, (_match, expression: string) => {
		const normalized = expression.trim();
		if (/^branch\s*\|\s*sanitize$/.test(normalized)) return branch.replace(/[\\/]/g, "-");
		if (Object.hasOwn(values, normalized)) return values[normalized];
		throw new Error(`Unsupported worktree-path expression: ${normalized}`);
	});
	if (/[{}\0\r\n]/.test(path)) throw new Error("Invalid worktree-path template.");
	if (path.startsWith("~/")) path = join(homedir(), path.slice(2));
	return resolve(repoRoot, path);
}
export function initConfig(sourceRoot?: string): string {
	const target = sourceRoot === undefined ? globalConfigPath() : join(sourceRoot, "ww.toml");
	const content = `# ww creation settings. Project scalar values override global values.
# Relative destinations resolve against the primary worktree root.
worktree-path = "~/wt/{{ repo }}/{{ branch | sanitize }}"

# Strict cloning fails rather than silently making regular copies.
# Set false to use independent regular copies with additional disk usage.
cow = true

[copy]
# Exclusions affect extras only. Global and project lists combine.
# Examples: ["build/", "**/.cache/", "node_modules/"]
exclude = []
# Matching extras become symbolic links to the primary worktree instead of copies.
# Missing primary entries are skipped. Exclusions win. Examples: [".omp/AGENTS.md", "notes/"]
symlink = []
`;
	mkdirSync(dirname(target), { recursive: true });
	const temp = join(dirname(target), `.ww-${randomUUID()}.tmp`);
	const fd = openSync(temp, "wx", 0o600);
	try {
		try {
			writeFileSync(fd, content);
			fsyncSync(fd);
		} finally {
			closeSync(fd);
		}
		// Publish a complete file atomically without replacing files or following target links.
		try {
			linkSync(temp, target);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "EEXIST")
				throw new Error(`Configuration already exists: ${target}. Edit it instead.`);
			throw error;
		}
		return target;
	} finally {
		unlinkSync(temp);
	}
}

export function setGlobalCow(value: boolean): string {
	const requested = globalConfigPath();
	mkdirSync(dirname(requested), { recursive: true });
	let target = requested;
	try {
		if (lstatSync(requested).isSymbolicLink()) target = realpathSync(requested);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		try {
			lstatSync(requested);
			throw new Error(`Dangling configuration link: ${requested}`);
		} catch (nested) {
			if ((nested as NodeJS.ErrnoException).code !== "ENOENT") throw nested;
		}
	}
	const lock = `${target}.lock`;
	let lockFd: number;
	try {
		lockFd = openSync(lock, "wx", 0o600);
	} catch {
		throw new Error(`Configuration is busy or unwritable: ${target} (lock ${lock})`);
	}
	const temp = join(dirname(target), `.ww-${randomUUID()}.tmp`);
	try {
		let original: string | undefined;
		let mode = 0o600;
		if (existsSync(target)) {
			if (!lstatSync(target).isFile()) throw new Error(`Configuration is not a regular file: ${target}`);
			mode = statSync(target).mode & 0o777;
			original = readFileSync(target, "utf8");
			parse(original, target);
		}
		const input = original || "";
		const ast = parseForESLint(input).ast;
		const entry = ast.body[0].body.find(
			node =>
				node.type === "TOMLKeyValue" &&
				node.key.keys.length === 1 &&
				(node.key.keys[0].type === "TOMLBare" ? node.key.keys[0].name : node.key.keys[0].value) === "cow",
		);
		let output: string;
		if (entry?.type === "TOMLKeyValue") {
			if (typeof parse(input, target).cow !== "boolean") throw new Error(`cow must be a boolean in ${target}`);
			output = input.slice(0, entry.value.range[0]) + String(value) + input.slice(entry.value.range[1]);
		} else output = `cow = ${value}\n${input}`;
		if (parse(output, target).cow !== value) throw new Error("Configuration edit failed validation.");
		const fd = openSync(temp, "wx", mode);
		try {
			fchmodSync(fd, mode);
			writeFileSync(fd, output);
			fsyncSync(fd);
		} finally {
			closeSync(fd);
		}
		if (original === undefined) linkSync(temp, target);
		else {
			if (
				!lstatSync(target).isFile() ||
				readFileSync(target, "utf8") !== original ||
				(target !== requested && realpathSync(requested) !== target)
			)
				throw new Error(`Configuration changed during edit: ${target}`);
			renameSync(temp, target);
		}
		return requested;
	} finally {
		try {
			unlinkSync(temp);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT")
				console.error(`Cannot remove temporary config: ${temp}`);
		}
		closeSync(lockFd);
		unlinkSync(lock);
	}
}
