"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bold, Eraser, Italic, Link2, List, ListOrdered, Redo2, Strikethrough, Underline, Undo2 } from "lucide-react";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

const BLOCKS = [
  { tag: "p", label: "Normal text" },
  { tag: "h2", label: "Heading" },
  { tag: "h3", label: "Subheading" },
  { tag: "blockquote", label: "Quote" },
];

const TOOLS = [
  { command: "bold", label: "Bold", icon: Bold, toggle: true },
  { command: "italic", label: "Italic", icon: Italic, toggle: true },
  { command: "underline", label: "Underline", icon: Underline, toggle: true },
  { command: "strikeThrough", label: "Strikethrough", icon: Strikethrough, toggle: true },
  { command: "insertUnorderedList", label: "Bulleted list", icon: List, toggle: true },
  { command: "insertOrderedList", label: "Numbered list", icon: ListOrdered, toggle: true },
  { command: "link", label: "Add link", icon: Link2, toggle: false },
  { command: "removeFormat", label: "Clear formatting", icon: Eraser, toggle: false },
  { command: "undo", label: "Undo", icon: Undo2, toggle: false },
  { command: "redo", label: "Redo", icon: Redo2, toggle: false },
];

/** Text copied from Word or a website: keep its structure, drop its fonts, colours and classes. */
function cleanPastedHtml(html: string) {
  const doc = new DOMParser().parseFromString(sanitizeHtml(html), "text/html");
  doc.body.querySelectorAll("*").forEach((el) => {
    el.removeAttribute("style");
    el.removeAttribute("class");
  });
  return doc.body.innerHTML;
}

/**
 * Formatted text editor whose value is HTML. It uses the browser's own editing commands, so existing content
 * (price tables and their styles included) stays exactly as it was. The server sanitizes whatever is saved.
 */
export function RichTextEditor({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  label: string;
  placeholder?: string;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastHtml = useRef<string | null>(null);
  const clearedHtml = useRef<string | null>(null);
  const [active, setActive] = useState<string[]>([]);
  const [block, setBlock] = useState("p");

  // Content set from outside (a loaded draft, an AI draft). What was typed here is already on screen,
  // and writing it again would move the cursor.
  useEffect(() => {
    if (!editorRef.current || value === lastHtml.current) return;
    lastHtml.current = value;
    clearedHtml.current = null;
    editorRef.current.innerHTML = sanitizeHtml(value).trim();
  }, [value]);

  useEffect(() => {
    const readSelection = () => {
      const editor = editorRef.current;
      const node = document.getSelection()?.anchorNode;
      if (!editor || !node || !editor.contains(node)) return;
      setActive(TOOLS.filter((t) => t.toggle && document.queryCommandState(t.command)).map((t) => t.command));
      const parent = node instanceof Element ? node : node.parentElement;
      const found = parent?.closest("h1, h2, h3, h4, blockquote");
      const tag = found && editor.contains(found) ? found.tagName.toLowerCase() : "p";
      setBlock(tag === "h1" ? "h2" : tag === "h4" ? "h3" : tag);
    };
    document.addEventListener("selectionchange", readSelection);
    return () => document.removeEventListener("selectionchange", readSelection);
  }, []);

  const emit = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const isEmpty = !editor.textContent?.trim() && !editor.querySelector("img, table, hr");
    const html = isEmpty ? "" : editor.innerHTML;
    lastHtml.current = html;
    onChange(html);
  };

  const isBlank = (editor: HTMLElement) => !editor.textContent?.trim() && !editor.querySelector("img, table, hr, li");

  /**
   * Deleting everything leaves an invisible empty heading in some browsers, and the next words would be typed
   * into it. Start again from a clean paragraph, and remember the text for Undo (the browser forgets it).
   */
  const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
    const editor = e.currentTarget;
    if ((e.nativeEvent as InputEvent).inputType?.startsWith("delete") && isBlank(editor)) {
      if (lastHtml.current) clearedHtml.current = lastHtml.current;
      editor.innerHTML = "<p><br></p>";
      document.getSelection()?.collapse(editor.firstChild, 0);
    }
    emit();
  };

  const run = (command: string, argument?: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    if (command === "undo" && clearedHtml.current && isBlank(editor)) {
      editor.innerHTML = sanitizeHtml(clearedHtml.current);
      clearedHtml.current = null;
    } else {
      document.execCommand(command, false, argument);
    }
    emit();
  };

  // Same shortcuts in every browser
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const command = { b: "bold", i: "italic", u: "underline", z: "undo" }[e.key.toLowerCase()];
    if (!command) return;
    e.preventDefault();
    run(command);
  };

  const addLink = () => {
    const selection = document.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    if (!range || range.collapsed || !editorRef.current?.contains(range.commonAncestorContainer)) {
      window.alert("Select the text you want to turn into a link first.");
      return;
    }
    const typed = window.prompt("Link address:", "https://")?.trim();
    if (!typed || typed === "https://") return;
    const url = /^(https?:\/\/|mailto:|tel:)/i.test(typed) ? typed : `https://${typed}`;
    editorRef.current.focus();
    selection?.removeAllRanges();
    selection?.addRange(range);
    run("createLink", url);
  };

  return (
    <div className="rounded-xl border border-border bg-white focus-within:ring-2 focus-within:ring-primary/20">
      <div role="toolbar" aria-label={`${label} formatting`} className="flex flex-wrap items-center gap-0.5 p-1.5 border-b border-border bg-slate-50 rounded-t-xl">
        <select
          aria-label="Text style"
          value={block}
          onChange={(e) => {
            setBlock(e.target.value);
            run("formatBlock", `<${e.target.value}>`);
          }}
          className="mr-1 px-2 py-1 rounded-lg border border-border bg-white text-xs"
        >
          {BLOCKS.map((b) => (
            <option key={b.tag} value={b.tag}>
              {b.label}
            </option>
          ))}
        </select>
        {TOOLS.map(({ command, label: name, icon: Icon, toggle }) => {
          const on = active.includes(command);
          return (
            <button
              key={command}
              type="button"
              title={name}
              aria-label={name}
              aria-pressed={toggle ? on : undefined}
              // Keeps the text selection while the button is pressed
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => (command === "link" ? addLink() : run(command))}
              className={`p-1.5 rounded-lg transition cursor-pointer ${on ? "bg-primary/10 text-primary" : "text-slate-600 hover:bg-slate-200"}`}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          );
        })}
      </div>
      <div className="relative">
        {!value && placeholder && (
          <p aria-hidden className="absolute top-3 left-3 right-3 text-sm text-slate-400 pointer-events-none">
            {placeholder}
          </p>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={label}
          onFocus={() => {
            document.execCommand("defaultParagraphSeparator", false, "p");
            document.execCommand("styleWithCSS", false, "false");
          }}
          onInput={handleInput}
          onKeyDown={handleKeyDown}
          onPaste={(e) => {
            const html = e.clipboardData.getData("text/html");
            if (!html) return; // plain text: the browser inserts it as is
            e.preventDefault();
            run("insertHTML", cleanPastedHtml(html));
          }}
          className="rich-text min-h-44 max-h-96 overflow-y-auto p-3 text-sm leading-relaxed text-slate-800 break-words focus:outline-none"
        />
      </div>
    </div>
  );
}
