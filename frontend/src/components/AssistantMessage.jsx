import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { normalizeChatMarkdown } from "../utils/normalizeChatMarkdown.js";

const markdownComponents = {
  h1: ({ children }) => (
    <h1 className="mb-2 mt-4 text-base font-semibold leading-6 text-slate-900 first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-2 mt-4 text-[15px] font-semibold leading-6 text-slate-900 first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-1.5 mt-3 text-sm font-semibold leading-6 text-slate-900 first:mt-0">
      {children}
    </h3>
  ),
  p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
  ul: ({ children }) => (
    <ul className="mb-3 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-3 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>
  ),
  li: ({ children }) => <li className="pl-1">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
  em: ({ children }) => <em>{children}</em>,
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-violet-300 pl-3 text-slate-600">
      {children}
    </blockquote>
  ),
  a: ({ children, href }) => (
    <a
      href={href}
      className="font-medium text-blue-700 underline decoration-blue-200 underline-offset-2"
      target="_blank"
      rel="noreferrer"
    >
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="my-3 max-w-full overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full border-collapse text-left text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-slate-50 text-slate-800">{children}</thead>,
  th: ({ children }) => (
    <th className="border-b border-slate-200 px-3 py-2 font-semibold">{children}</th>
  ),
  td: ({ children }) => (
    <td className="border-b border-slate-100 px-3 py-2 align-top last:border-b-0">
      {children}
    </td>
  ),
  pre: ({ children }) => (
    <pre className="my-3 max-w-full overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-50">
      {children}
    </pre>
  ),
  code: ({ children, className }) => {
    const isBlock = Boolean(className) || String(children).includes("\n");
    return (
      <code
        className={
          isBlock
            ? "font-mono"
            : "rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-slate-800"
        }
      >
        {children}
      </code>
    );
  },
  hr: () => <hr className="my-4 border-slate-200" />,
};

export default function AssistantMessage({ content }) {
  return (
    <div className="min-w-0 max-w-full break-words text-sm leading-6 text-slate-700">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {normalizeChatMarkdown(content)}
      </ReactMarkdown>
    </div>
  );
}
