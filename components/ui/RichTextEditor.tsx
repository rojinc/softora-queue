"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

interface RichTextEditorProps {
    value: string
    onChange: (value: string) => void
    placeholder?: string
    minHeight?: string
    className?: string
    disabled?: boolean
}

type FormatAction = "bold" | "italic" | "underline" | "strikethrough" | "insertUnorderedList" | "insertOrderedList" | "formatBlock"

const TOOLBAR_BUTTONS: { command: FormatAction; label: string; arg?: string }[] = [
    { command: "bold", label: "B" },
    { command: "italic", label: "I" },
    { command: "underline", label: "U" },
    { command: "strikethrough", label: "S" },
    { command: "insertUnorderedList", label: "List" },
    { command: "insertOrderedList", label: "1." },
    { command: "formatBlock", label: "Code", arg: "pre" },
]

export function RichTextEditor({
    value,
    onChange,
    placeholder = "Type your message...",
    minHeight = "120px",
    className,
    disabled = false,
}: RichTextEditorProps) {
    const editorRef = React.useRef<HTMLDivElement>(null)
    const isInternalUpdate = React.useRef(false)

    React.useEffect(() => {
        if (editorRef.current && !isInternalUpdate.current) {
            if (editorRef.current.innerHTML !== value) {
                editorRef.current.innerHTML = value
            }
        }
        isInternalUpdate.current = false
    }, [value])

    function handleInput() {
        if (editorRef.current) {
            isInternalUpdate.current = true
            onChange(editorRef.current.innerHTML)
        }
    }

    function execCommand(command: FormatAction, arg?: string) {
        editorRef.current?.focus()
        document.execCommand(command, false, arg)
        handleInput()
    }

    function handleKeyDown(e: React.KeyboardEvent) {
        if (e.key === "Tab") {
            e.preventDefault()
            document.execCommand("insertText", false, "    ")
            handleInput()
        }
    }

    return (
        <div className={cn(
            "border border-white/10 rounded-lg overflow-hidden bg-black/30 transition-colors focus-within:border-brand-gold/30",
            disabled && "opacity-50 pointer-events-none",
            className
        )}>
            {/* Toolbar */}
            <div className="flex items-center gap-0.5 px-2 py-1.5 border-b border-white/5 bg-black/20">
                {TOOLBAR_BUTTONS.map((btn) => (
                    <button
                        key={btn.command + (btn.arg || "")}
                        type="button"
                        onMouseDown={(e) => {
                            e.preventDefault()
                            execCommand(btn.command, btn.arg)
                        }}
                        className={cn(
                            "px-2.5 py-1 text-xs font-medium rounded transition-colors",
                            "text-chrome-400 hover:text-white hover:bg-white/10",
                            btn.command === "bold" && "font-bold",
                            btn.command === "italic" && "italic",
                            btn.command === "underline" && "underline",
                            btn.command === "strikethrough" && "line-through",
                        )}
                        title={btn.label}
                    >
                        {btn.label}
                    </button>
                ))}
            </div>

            {/* Editor area */}
            <div
                ref={editorRef}
                contentEditable={!disabled}
                suppressContentEditableWarning
                onInput={handleInput}
                onKeyDown={handleKeyDown}
                data-placeholder={placeholder}
                className={cn(
                    "px-4 py-3 text-sm text-white/90 outline-none",
                    "prose prose-invert prose-sm max-w-none",
                    "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5",
                    "[&_pre]:bg-black/40 [&_pre]:rounded [&_pre]:px-3 [&_pre]:py-2 [&_pre]:text-xs [&_pre]:font-mono [&_pre]:text-chrome-300",
                    "[&_b]:font-bold [&_strong]:font-bold",
                    "[&_i]:italic [&_em]:italic",
                    "empty:before:content-[attr(data-placeholder)] empty:before:text-chrome-600 empty:before:pointer-events-none",
                    "dialog-scroll overflow-y-auto"
                )}
                style={{ minHeight }}
            />
        </div>
    )
}

export function RichTextDisplay({ content, className }: { content: string; className?: string }) {
    return (
        <div
            className={cn(
                "text-sm text-white/80",
                "prose prose-invert prose-sm max-w-none",
                "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5",
                "[&_pre]:bg-black/40 [&_pre]:rounded [&_pre]:px-3 [&_pre]:py-2 [&_pre]:text-xs [&_pre]:font-mono [&_pre]:text-chrome-300",
                "[&_b]:font-bold [&_strong]:font-bold",
                "[&_a]:text-brand-gold [&_a]:underline",
                className
            )}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(content) }}
        />
    )
}

const ALLOWED_TAGS = new Set([
    "b", "strong", "i", "em", "u", "s", "strike", "del",
    "ul", "ol", "li", "br", "p", "div", "span", "pre", "code",
    "h1", "h2", "h3", "h4", "h5", "h6", "blockquote",
])

function sanitizeHtml(html: string): string {
    // Strip any tags not in the allowed list and remove all attributes except style
    return html.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/gi, (match, tag) => {
        const tagLower = tag.toLowerCase()
        if (!ALLOWED_TAGS.has(tagLower)) return ""
        // Strip all attributes
        if (match.startsWith("</")) return `</${tagLower}>`
        return `<${tagLower}>`
    })
        // Remove script content that might slip through
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
        .replace(/on\w+\s*=\s*["'][^"']*["']/gi, "")
        .replace(/javascript\s*:/gi, "")
}
