import { ExternalLink, X } from "lucide-react";

interface FilePreviewModalProps {
  title: string;
  url: string;
  onClose: () => void;
}

export function FilePreviewModal({ title, url, onClose }: FilePreviewModalProps) {
  const isPdf = url.toLowerCase().includes(".pdf");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="card flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-purdue-black">{title}</h3>
          <div className="flex items-center gap-2">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in New Tab
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto bg-neutral-50 p-4">
          {isPdf ? (
            <iframe
              src={url}
              title={title}
              className="h-[72vh] w-full rounded-lg border border-neutral-200 bg-white"
            />
          ) : (
            <img
              src={url}
              alt={title}
              className="mx-auto max-h-[72vh] rounded-lg border border-neutral-200 bg-white object-contain"
            />
          )}
        </div>
      </div>
    </div>
  );
}
