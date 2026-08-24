"use client"

import { useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  RiDeleteBinLine,
  RiFilePdfLine,
  RiLoader4Line,
  RiUploadCloud2Line,
} from "@remixicon/react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import {
  MAX_PDF_BYTES,
  formatFileSize,
  uploadPdfForIndexing,
} from "@/lib/api/documents"
import { MO } from "@/lib/react-query/mutation-options"
import { QO } from "@/lib/react-query/query-options"
import type { GetV1DocumentsResponse } from "@repo/api-client/types"
import { cn } from "@/lib/utils"

type DocumentItem = GetV1DocumentsResponse["data"]["items"][number]

export function DocumentVault() {
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [uploadPercent, setUploadPercent] = useState<number | null>(null)

  const { data, isLoading } = useQuery(QO.Documents())

  const invalidateDocuments = () =>
    queryClient.invalidateQueries({ queryKey: QO.Documents().queryKey })

  const activateMutation = useMutation({
    ...MO.ActivateDocument(),
    onSuccess: () => {
      void invalidateDocuments()
      toast.success("Active document updated.")
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not set the active document."),
  })

  const deleteMutation = useMutation({
    ...MO.DeleteDocument(),
    onSuccess: () => {
      void invalidateDocuments()
      toast.success("Document deleted.")
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not delete the document."),
  })

  const uploadMutation = useMutation({
    mutationFn: (file: File) =>
      uploadPdfForIndexing(file, (percent) => setUploadPercent(percent)),
    onSuccess: async (doc) => {
      await activateMutation.mutateAsync(doc.document_id).catch(() => undefined)
      await invalidateDocuments()
      toast.success(
        `${doc.title} indexed · ${doc.page_count} pages active for voice Q&A`
      )
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : "Upload failed. Please try again."
      ),
    onSettled: () => setUploadPercent(null),
  })

  const handleFile = (file: File | undefined | null) => {
    if (!file || uploadMutation.isPending) return
    if (file.type !== "application/pdf") {
      toast.error("Only PDF files are supported.")
      return
    }
    if (file.size > MAX_PDF_BYTES) {
      toast.error("File size exceeds the 5 MB limit. Please upload a smaller PDF.")
      return
    }
    uploadMutation.mutate(file)
  }

  const busy = uploadMutation.isPending || activateMutation.isPending

  return (
    <div className="mt-8 rounded-lg border border-border bg-card p-4 sm:p-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-medium">Documents</h2>
          <p className="mt-1 max-w-[54ch] text-sm/6 text-muted-foreground">
            Upload a PDF and ask questions across every page by voice, in your
            language.
          </p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          handleFile(event.target.files?.[0])
          event.currentTarget.value = ""
        }}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          handleFile(event.dataTransfer.files?.[0])
        }}
        disabled={busy}
        className={cn(
          "mt-4 flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed p-8 text-center transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60",
          dragging && "border-primary bg-accent/40"
        )}
      >
        {uploadPercent !== null ? (
          <RiLoader4Line className="size-6 animate-spin text-muted-foreground" />
        ) : (
          <RiUploadCloud2Line className="size-6 text-muted-foreground" />
        )}
        <span className="text-sm font-medium">
          Drag &amp; drop your PDF here, or click to browse (Max 5 MB)
        </span>
        <span className="text-xs text-muted-foreground">
          Text-based PDFs only · scanned documents are not supported yet
        </span>
      </button>

      {uploadPercent !== null ? (
        <div className="mt-4 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {uploadPercent >= 100
                ? "Extracting text and indexing into vector store…"
                : "Uploading…"}
            </span>
            <span className="font-mono tabular-nums">{uploadPercent}%</span>
          </div>
          <Progress value={uploadPercent} />
        </div>
      ) : null}

      <ul role="list" className="mt-2">
        {isLoading ? (
          <li className="border-t border-border pt-4 text-sm text-muted-foreground">
            Loading documents…
          </li>
        ) : data && data.items.length > 0 ? (
          data.items.map((doc: DocumentItem) => (
            <li
              key={doc.id}
              className="flex items-center gap-3 border-t border-border py-3"
            >
              <RiFilePdfLine className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{doc.title}</p>
                <p className="text-xs text-muted-foreground">
                  {formatFileSize(doc.fileSizeBytes)} · {doc.pageCount} pages ·{" "}
                  {doc.chunkCount} chunks indexed
                </p>
              </div>
              {doc.isActive ? (
                <Badge>Active</Badge>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => activateMutation.mutate(doc.id)}
                >
                  Set active
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Delete ${doc.title}`}
                disabled={busy}
                onClick={() => deleteMutation.mutate(doc.id)}
              >
                <RiDeleteBinLine />
              </Button>
            </li>
          ))
        ) : (
          <li className="border-t border-border pt-4 text-sm text-muted-foreground">
            No documents yet. Upload a PDF above to make it voice-searchable.
          </li>
        )}
      </ul>
    </div>
  )
}
