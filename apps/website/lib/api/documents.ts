import { ApiError } from "@/lib/api/error"

export const MAX_PDF_BYTES = 5 * 1024 * 1024

export type IndexedDocument = {
  document_id: string
  title: string
  page_count: number
  chunk_count: number
  char_count: number
  language: string
}

export const uploadPdfForIndexing = (
  file: File,
  onProgress: (percent: number) => void
): Promise<IndexedDocument> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/proxy/v1/documents/index")
    xhr.setRequestHeader("Content-Type", "application/pdf")
    xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name))
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    }
    xhr.onload = () => {
      let body: unknown = null
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        body = null
      }
      if (xhr.status === 201) {
        resolve(body as IndexedDocument)
        return
      }
      const payload = body as { error?: string; message?: string } | null
      reject(
        new ApiError(
          payload?.message ??
            payload?.error ??
            `Upload failed with status ${xhr.status}`,
          xhr.status
        )
      )
    }
    xhr.onerror = () => {
      reject(new ApiError("Network error while uploading the PDF", 0))
    }
    xhr.send(file)
  })

export const formatFileSize = (bytes: number): string =>
  `${(bytes / (1024 * 1024)).toFixed(1)} MB`
