/** Split an answer into its opening sentences and the detailed plan that follows. */
export function splitAnswer(markdown: string) {
  const blocks = markdown.trim().split(/\n\s*\n/);
  let end = 0;
  while (end < Math.min(blocks.length, 2) && !/^\s*(#|\||[-*+] |\d+[.)] |\*\*[^*]+\*\*\s*:?|>|```)/.test(blocks[end])) end++;
  return { intro: blocks.slice(0, end).join("\n\n"), plan: blocks.slice(end).join("\n\n") };
}

const plain = (line: string) => line.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/<br\s*\/?>/gi, " ").replace(/[*_`#>]/g, "")
  .replace(/^\s*(?:[-+•]|\d+[.)])\s+/, "").replace(/\s*\|\s*/g, " · ").replace(/^[\s·]+|[\s·]+$/g, "").replace(/\s+/g, " ");

/** What the plan itself says about a place: the fullest sentence that names it. */
export function mentionOf(name: string, markdown: string): string | null {
  const wanted = name.toLowerCase();
  const found = markdown.split("\n").filter((line) => line.toLowerCase().includes(wanted) && !/^\s*#/.test(line)).map(plain)
    .filter((line) => line.length > name.length + 12);
  if (!found.length) return null;
  const line = found.sort((a, b) => Math.min(b.length, 220) - Math.min(a.length, 220))[0];
  if (line.length <= 220) return line;
  const sentence = line.split(/(?<=[.;!?])\s+/).find((s) => s.toLowerCase().includes(wanted)) ?? line;
  return sentence.length <= 220 ? sentence : `${sentence.slice(0, 217).replace(/\s+\S*$/, "")}…`;
}
