const CODE_SPANS_AND_BLOCKS = /(```[\s\S]*?```|`[^`\n]*`)/g;

export function normalizeChatMarkdown(value) {
  const markdown = typeof value === "string" ? value : "";
  return markdown
    .split(CODE_SPANS_AND_BLOCKS)
    .map((part, index) => {
      if (index % 2 === 1) return part;
      return part
        .replace(/\\r?\\n/g, "\n")
        .replace(/(?:\\)+(?=[#*_~\[\]])/g, "")
        .replace(/\n{3,}/g, "\n\n");
    })
    .join("")
    .trim();
}
