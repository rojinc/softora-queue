"use client"

import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"

interface DialogProps {
    isOpen: boolean
    onClose: () => void
    title: string
    description?: React.ReactNode
    children?: React.ReactNode
    footer?: React.ReactNode
}

export function Dialog({ isOpen, onClose, title, description, children, footer }: DialogProps) {
    // Prevent scrolling when open
    React.useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = "hidden"
        } else {
            document.body.style.overflow = ""
        }
        return () => {
            document.body.style.overflow = ""
        }
    }, [isOpen])

    return (
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-200 flex items-end sm:items-center justify-center">
                    {/* Backdrop */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
                        onClick={onClose}
                    />

                    {/* Dialog Panel */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        transition={{
                            duration: 0.3,
                            ease: [0.23, 1, 0.32, 1]
                        }}
                        className="relative w-full sm:max-w-md bg-chrome-950 border border-white/10 sm:rounded-xl rounded-t-xl shadow-2xl overflow-hidden text-left flex flex-col max-h-[85vh] sm:max-h-[90vh] sm:mx-4"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Subtle Metallic/Gold Top Edge Highlight */}
                        <div className="absolute top-0 left-0 right-0 h-px bg-linear-to-r from-transparent via-brand-gold/30 to-transparent" />

                        {/* Scrollable content area */}
                        <div className="overflow-y-auto overscroll-contain flex-1 p-6 dialog-scroll">
                            <div className="flex flex-col gap-4">
                                <div className="pr-8">
                                    <h2 className="text-xl font-bold tracking-tight text-white mb-1.5">{title}</h2>
                                    {description && (
                                        <div className="text-sm text-chrome-400">
                                            {description}
                                        </div>
                                    )}
                                </div>

                                {children && (
                                    <div className="py-2">
                                        {children}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Sticky footer */}
                        {footer && (
                            <div className="flex items-center justify-end gap-3 border-t border-white/5 px-6 py-4 bg-chrome-950 shrink-0">
                                {footer}
                            </div>
                        )}

                        {/* Close button top right */}
                        <button
                            onClick={onClose}
                            className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-md border border-transparent hover:border-white/10 text-chrome-500 hover:text-white hover:bg-white/5 transition-colors z-10"
                            aria-label="Close"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                            </svg>
                        </button>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}
