import { existsSync } from "node:fs";
import { discover, gitResult } from "./git";

export const commandOptions: Record<string, string[]> = {
	create: ["from"],
	list: [],
	path: [],
	remove: ["force"],
	config: ["global", "project"],
	completions: [],
};

export function complete(words: string[], cursor: number): string[] {
	if (
		!Number.isSafeInteger(cursor) ||
		cursor < 0 ||
		cursor >= words.length ||
		words.some(word => /[\0\r\n]/.test(word))
	)
		return [];
	const current = words[cursor];
	const editedFrom = current.length > 2 && current.startsWith("--") && "--from".startsWith(current);
	let commandIndex = -1,
		leadingValue = false,
		leadingEnded = false;
	for (let i = 0; i < words.length; i++) {
		const word = words[i];
		if (leadingValue) {
			leadingValue = false;
			continue;
		}
		if (!leadingEnded && word === "--" && i !== cursor) {
			leadingEnded = true;
			continue;
		}
		if (!leadingEnded && word.startsWith("-")) {
			leadingValue = word === "--from" || (i === cursor && editedFrom);
			continue;
		}
		commandIndex = i;
		break;
	}
	if (commandIndex === cursor || (cursor === 0 && commandIndex < 0))
		return current.startsWith("-")
			? words.length === 1
				? ["--help", "--help-agent", "--version"]
				: []
			: Object.keys(commandOptions);
	const command = words[commandIndex];
	if (!Object.hasOwn(commandOptions, command)) return [];
	const used = new Set<string>(),
		positions: string[] = [];
	let ended = false,
		pending = false,
		currentEnded = false,
		currentValue = false,
		slot = 0;
	for (let i = 0; i < words.length; i++) {
		if (i === commandIndex) continue;
		const word = words[i];
		if (i === cursor) {
			currentEnded = ended;
			currentValue = pending;
			slot = positions.length;
			pending = !pending && !ended && command === "create" && editedFrom;
			continue;
		}
		if (pending) {
			pending = false;
			continue;
		}
		if (!ended && word === "--") {
			ended = true;
			continue;
		}
		if (!ended && word.startsWith("-")) {
			const equals = word.indexOf("=");
			const option = word.slice(2, equals < 0 ? undefined : equals);
			if (
				!word.startsWith("--") ||
				!commandOptions[command].includes(option) ||
				used.has(option) ||
				(equals >= 0 && option !== "from")
			)
				return [];
			used.add(option);
			pending = option === "from" && equals < 0;
		} else positions.push(word);
	}
	if (used.has("global") && used.has("project")) return [];
	const inline = !currentEnded && command === "create" && current.startsWith("--from=");
	if (currentValue || inline) {
		if (positions.length > 1 || (inline && used.has("from"))) return [];
		const refs = repositoryCandidates("from");
		return inline ? refs.map(ref => `--from=${ref}`) : refs;
	}
	type Rule = string[] | null;
	const fits = (rules: Rule[], insert: boolean) =>
		positions.length + Number(insert) <= rules.length &&
		positions.every((word, i) => {
			const rule = rules[i + Number(insert && i >= slot)];
			return rule === null || rule.includes(word);
		});
	const patterns: Rule[][] =
		command === "config"
			? [[["init"]], [["set"], ["cow"], ["true", "false"]]]
			: command === "completions"
				? [[["bash", "zsh", "fish"]]]
				: command === "list"
					? [[]]
					: [[null]];
	const candidates: string[] = [];
	if (!current || !current.startsWith("-") || currentEnded) {
		for (const rules of patterns) {
			if (command === "config" && used.has("project") && rules.length > 1) continue;
			const choices = rules[slot];
			if (fits(rules, true) && choices) candidates.push(...choices);
		}
		if (
			positions.length === 0 &&
			(command === "path" || command === "remove" || (command === "create" && !used.has("from")))
		) {
			candidates.push(...repositoryCandidates(command));
		}
	}
	if (!currentEnded && (!current || current.startsWith("-")) && patterns.some(rules => fits(rules, false))) {
		let options = commandOptions[command];
		if (command === "config")
			options =
				positions[0] === "init"
					? used.size
						? []
						: ["global", "project"]
					: positions[0] === "set" && !used.has("project")
						? ["global"]
						: [];
		for (const option of options) if (!used.has(option)) candidates.push(`--${option}`);
	}
	return candidates;
}

const offline = ["--no-lazy-fetch", "--no-optional-locks", "-c", "core.warnAmbiguousRefs=true"];

function repositoryCandidates(kind: "create" | "from" | "path" | "remove"): string[] {
	try {
		const repo = discover();
		if (kind === "create") {
			const refs = gitResult(repo.source, [...offline, "for-each-ref", "--format=%(refname)", "refs/heads/"]);
			if (refs.status !== 0) return [];
			const checkedOut = new Set(repo.worktrees.map(worktree => worktree.branch));
			return refs.stdout
				.split("\n")
				.filter(ref => ref.startsWith("refs/heads/"))
				.map(ref => ref.slice(11))
				.filter(branch => !checkedOut.has(branch));
		}
		if (kind === "from") {
			const refs = gitResult(repo.source, [
				...offline,
				"for-each-ref",
				"--format=%(refname)%00%(refname:short)%00%(objecttype)%00%(*objecttype)",
				"refs/heads/",
				"refs/remotes/",
				"refs/tags/",
			]);
			const candidates: string[] = [];
			if (refs.status === 0)
				for (const row of refs.stdout.split("\n")) {
					const [ref, name, direct, peeled] = row.split("\0");
					if (
						direct === "commit" ||
						peeled === "commit" ||
						(peeled === "tag" &&
							gitResult(repo.source, [...offline, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`])
								.status === 0)
					)
						candidates.push(name);
				}
			if (gitResult(repo.source, [...offline, "rev-parse", "--verify", "--quiet", "HEAD^{commit}"]).status === 0)
				candidates.push("HEAD");
			return [...new Set(candidates)];
		}
		const counts = new Map<string, number>();
		for (const worktree of repo.worktrees)
			if (worktree.branch) counts.set(worktree.branch, (counts.get(worktree.branch) ?? 0) + 1);
		return repo.worktrees
			.filter(
				worktree =>
					worktree.branch &&
					counts.get(worktree.branch) === 1 &&
					(kind === "path" ||
						(!worktree.primary &&
							!worktree.current &&
							!worktree.locked &&
							!worktree.prunable &&
							existsSync(worktree.path))),
			)
			.map(worktree => worktree.branch!);
	} catch {
		return [];
	}
}

const bashCompletion = `if (( BASH_VERSINFO[0] < 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] < 3) )); then
    printf '%s\\n' 'ww completion requires Bash 5.3 or newer.' >&2
    return 1
fi
__ww_complete() {
    COMPREPLY=()
    local line=$COMP_LINE point=$COMP_POINT token='' quote='' start=-1 i c next
    local prefix='' active_quote='' index=-1 whole suffix retained replacement encoded candidate rs=0
    local -a words=() starts=() ends=() before=() request=()
    compopt +o nospace
    for ((i=0; i<=\${#line}; i++)); do
        before[i]=$token
        if (( i == point )); then prefix=$token; active_quote=$quote; fi
        if (( i == \${#line} )); then
            if (( start >= 0 )); then words+=("$token"); starts+=("$start"); ends+=("$i"); fi
            break
        fi
        c=\${line:i:1}
        if (( i < point )) && [[ -z $quote && $c != '\\' && $COMP_WORDBREAKS == *"$c"* ]]; then
            rs=$((i+1))
            [[ $c != '@' && $c != '$' ]] || rs=$i
        fi
        if [[ $quote == "'" ]]; then
            if [[ $c == "'" ]]; then quote=''; else token+=$c; fi
        elif [[ $c == '\\' ]]; then
            (( i+1 < \${#line} )) || return 0
            (( start >= 0 )) || start=$i
            next=\${line:i+1:1}
            if [[ $quote == '"' && $next != '$' && $next != '\`' && $next != '"' && $next != '\\' ]]; then
                token+=$c
            else
                (( i+1 != point )) || return 0
                ((i++))
                before[i]=$token
                token+=$next
            fi
        elif [[ $quote == '"' ]]; then
            if [[ $c == '"' ]]; then quote=''; else token+=$c; fi
        elif [[ $c == "'" || $c == '"' ]]; then
            (( start >= 0 )) || start=$i
            quote=$c
            (( i >= point )) || rs=$((i+1))
        elif [[ $c == ' ' || $c == $'\\t' ]]; then
            if (( start >= 0 )); then words+=("$token"); starts+=("$start"); ends+=("$i"); fi
            start=-1; token=''
        elif [[ $c == ';' || $c == '|' || $c == '&' || $c == '(' || $c == ')' || $c == '<' || $c == '>' || $c == $'\\n' ]]; then
            return 0
        else
            (( start >= 0 )) || start=$i
            token+=$c
        fi
    done
    for ((i=0; i<\${#words[@]}; i++)); do
        if (( starts[i] <= point && point <= ends[i] )); then index=$i; break; fi
    done
    if (( index < 0 )); then
        index=0
        while (( index < \${#words[@]} && ends[index] < point )); do ((index++)); done
        words=("\${words[@]:0:index}" '' "\${words[@]:index}")
        prefix=''; active_quote=''
    fi
    (( index > 0 )) || return 0
    [[ \${words[0]} == ww ]] || return 0
    whole=\${words[index]}
    [[ $whole == "$prefix"* ]] || return 0
    suffix=\${whole:\${#prefix}}
    retained=\${before[rs]}
    request=("\${words[@]:1}")
    request[index-1]=$prefix
    [[ -z $suffix && $point == \${#line} ]] || compopt -o nospace
    while IFS= read -r candidate; do
        [[ $candidate == "$prefix"* && $candidate == "$retained"* ]] || continue
        replacement=\${candidate:\${#retained}}
        if [[ -n $suffix ]]; then
            [[ $replacement == *"$suffix" ]] || continue
            replacement=\${replacement:0:\${#replacement}-\${#suffix}}
        fi
        case $active_quote in
            "'") encoded=\${replacement//\\'/\\'\\\\\\'\\'} ;;
            '"')
                encoded=\${replacement//\\\\/\\\\\\\\}
                encoded=\${encoded//\\"/\\\\\\"}
                encoded=\${encoded//\\$/\\\\\\$}
                encoded=\${encoded//\\\`/\\\\\\\`}
                ;;
            *) printf -v encoded '%q' "$replacement" ;;
        esac
        COMPREPLY+=("$encoded")
    done < <(command ww __complete "$((index-1))" -- "\${request[@]}" 2>/dev/null)
    return 0
}
complete -o noquote -F __ww_complete ww
`;

const zshCompletion = `if (( ! $+functions[compdef] )); then
    print -u2 -- 'Initialize Zsh completion with compinit before loading ww completion.'
    return 1
fi
__ww_complete() {
    local -a request left candidates displays
    local -A descriptions
    local prefix whole suffix candidate label
    local index=$((CURRENT-2))
    (( index >= 0 )) || return 0
    request=("\${(@Q)words[2,-1]}")
    left=("\${(@Q)\${(z)LBUFFER}}")
    prefix=\${left[-1]}
    if [[ $LBUFFER == *[[:space:]] && \${#left} -le $((CURRENT-1)) ]]; then
        prefix=''
    fi
    whole=\${request[index+1]}
    if [[ $whole != "$prefix"* && -n \${compstate[quote]} ]]; then
        whole="\${words[CURRENT]}\${compstate[quote]}"
        whole=\${(Q)whole}
    fi
    [[ $whole == "$prefix"* ]] || return 0
    suffix=\${whole[\${#prefix}+1,-1]}
    request[index+1]=$prefix
    candidates=("\${(@f)$(command ww __complete "$index" -- "\${request[@]}" 2>/dev/null)}")
    (( \${#candidates} )) || return 0
    PREFIX=$prefix
    SUFFIX=$suffix
    if (( index == 0 )); then
        descriptions=(
            create 'Create a worktree and copy extras'
            list 'Show registered worktrees'
            path 'Print a worktree path'
            remove 'Remove a secondary worktree; retain its branch'
            config 'Manage configuration'
            completions 'Generate shell completion definitions'
            --help 'Show command help'
            --help-agent 'Show operational guidance for AI agents'
            --version 'Show the installed version'
        )
    elif [[ \${request[1]} == config && $index == 1 ]]; then
        descriptions=(init 'Create a starter configuration' set 'Change a configuration value')
    fi
    if (( \${request[(ie)--]} >= index+1 )); then
        descriptions+=(
            --from 'Create from a local commit ref'
            --force 'Allow removal of local worktree contents'
            --global 'Use global configuration'
            --project 'Use configuration for this project'
        )
    fi
    for candidate in "\${candidates[@]}"; do
        if [[ -n \${descriptions[$candidate]} ]]; then
            printf -v label '%-14s -- %s' "$candidate" "\${descriptions[$candidate]}"
        else
            label=$candidate
        fi
        displays+=("$label")
    done
    compadd -l -d displays -- "\${candidates[@]}"
}
compdef __ww_complete ww
`;

const fishCompletion = `function __ww_complete
    command -sq ww; or return
    set -l words
    commandline --current-process --cut-at-cursor | read --tokenize --array words
    if test -z (commandline --current-token)
        set -a words ''
    end
    test (count $words) -ge 2; or return
    set -e words[1]
    command ww __complete (math (count $words) - 1) -- $words 2>/dev/null
end
complete --command ww --erase
complete --command ww --no-files --arguments '(__ww_complete)'
`;

export function completionScript(shell: string): string | undefined {
	switch (shell) {
		case "bash":
			return bashCompletion;
		case "zsh":
			return zshCompletion;
		case "fish":
			return fishCompletion;
	}
}
