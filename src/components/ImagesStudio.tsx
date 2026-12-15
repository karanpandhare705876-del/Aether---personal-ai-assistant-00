import React, { useRef, useState } from "react";
import {
  ImagePlus,
  Download,
  Loader2,
  Wand2,
  X,
  AlertCircle,
  Plug,
} from "lucide-react";
import { GeneratedImageArtifact } from "../types/aether";

interface ImagesStudioProps {
  gallery: GeneratedImageArtifact[];
  onImageCreated: (artifact: GeneratedImageArtifact) => void;
  onOpenIntegrations: () => void;
}

const ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4"] as const;

export const ImagesStudio: React.FC<ImagesStudioProps> = ({
  gallery,
  onImageCreated,
  onOpenIntegrations,
}) => {
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<string>("1:1");
  const [sourceImage, setSourceImage] = useState<{
    name: string;
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadSource = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.readAsDataURL(file);
    });
    setSourceImage({
      name: file.name,
      dataUrl,
      base64: dataUrl.split(",")[1] ?? "",
      mimeType: file.type,
    });
    e.target.value = "";
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          aspectRatio,
          sourceImageBase64: sourceImage?.base64,
          sourceMimeType: sourceImage?.mimeType,
        }),
      });
      const data = (await resp.json()) as {
        dataUrl?: string;
        mimeType?: string;
        aspectRatio?: string;
        caption?: string;
        error?: string;
      };
      if (!resp.ok || !data.dataUrl) {
        throw new Error(data.error || "Image generation failed.");
      }

      const artifact: GeneratedImageArtifact = {
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        prompt: data.caption || trimmed,
        dataUrl: data.dataUrl,
        mimeType: data.mimeType || "image/png",
        aspectRatio: data.aspectRatio || aspectRatio,
        createdAt: Date.now(),
      };
      onImageCreated(artifact);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to generate image."
      );
    } finally {
      setLoading(false);
    }
  };

  const downloadImage = (item: GeneratedImageArtifact) => {
    const a = document.createElement("a");
    a.href = item.dataUrl;
    a.download = `aether-image-${item.createdAt}.png`;
    a.click();
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-[#070b15] p-4 sm:p-8">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-50">
            Images
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            Generate or edit images and save results automatically to your Library.
          </p>
        </div>

        <form
          onSubmit={handleGenerate}
          className="rounded-2xl border border-slate-800 bg-[#0b1120] p-4 sm:p-5 space-y-4"
        >
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              sourceImage
                ? "Describe how to edit or transform the uploaded image..."
                : "Describe the image you want to create..."
            }
            aria-label="Image generation prompt"
            className="w-full resize-none rounded-xl border border-slate-800 bg-[#060913] px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />

          {sourceImage && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#060913] p-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={sourceImage.dataUrl}
                  alt={sourceImage.name}
                  className="h-12 w-12 rounded-lg object-cover border border-slate-700"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200 truncate">
                    Reference image: {sourceImage.name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Image editing mode active
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSourceImage(null)}
                aria-label="Remove reference image"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadSource}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#060913] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-500/50 cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5 text-sky-400" />
                <span>{sourceImage ? "Change Source Image" : "Edit Image"}</span>
              </button>

              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                aria-label="Image aspect ratio"
                className="rounded-lg border border-slate-700 bg-[#060913] px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer"
              >
                {ASPECT_RATIOS.map((ar) => (
                  <option key={ar} value={ar}>
                    Aspect {ar}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={!prompt.trim() || loading}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-45 transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  <span>{sourceImage ? "Apply Edit" : "Generate Image"}</span>
                </>
              )}
            </button>
          </div>
        </form>

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs sm:text-sm text-rose-200">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-rose-400 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={onOpenIntegrations}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-600/20 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-600 hover:text-white cursor-pointer"
            >
              <Plug className="h-3.5 w-3.5" />
              <span>Check Integrations</span>
            </button>
          </div>
        )}

        {gallery.length === 0 ? (
          <div className="rounded-2xl border border-slate-800/80 bg-[#0b1120] p-10 text-center text-xs sm:text-sm text-slate-500">
            Generated and edited images will appear here and sync to your Library.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {gallery.map((item) => (
              <div
                key={item.id}
                className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1120] flex flex-col"
              >
                <div className="aspect-square bg-[#050811] overflow-hidden">
                  <img
                    src={item.dataUrl}
                    alt={item.prompt}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                  <p className="text-xs text-slate-300 line-clamp-2">
                    {item.prompt}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSourceImage({
                          name: `generated-${item.id}.png`,
                          dataUrl: item.dataUrl,
                          base64: item.dataUrl.split(",")[1] ?? "",
                          mimeType: item.mimeType,
                        });
                      }}
                      className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-sky-500/50 cursor-pointer"
                    >
                      Use as Edit Base
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadImage(item)}
                      aria-label="Download image"
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-sky-600 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
