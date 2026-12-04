import React, { useState, useEffect } from "react";
import { THEME } from "../theme/index.ts";

interface Props {
  onUpload: (files: File[]) => void;
  accept?: string;
}

export function MaterialUploader({ onUpload, accept = "image/*" }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState("");

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith("image/"));
    if (files.length > 0) {
      onUpload(files);
    } else {
      setError("请上传图像文件");
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      onUpload(files);
    }
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      style={{
        border: `2px dashed ${dragOver ? THEME.color.accent : THEME.border.default}`,
        borderRadius: THEME.radius.md,
        padding: "20px 16px",
        textAlign: "center" as const,
        cursor: "pointer",
        background: dragOver ? THEME.bg.elevated : "transparent",
        transition: "all 0.2s",
      }}
      onClick={() => document.getElementById("material-upload")?.click()}
    >
      <input
        id="material-upload"
        type="file"
        accept={accept}
        multiple
        onChange={handleChange}
        style={{ display: "none" }}
      />
      <div style={{ fontSize: 32, marginBottom: 8 }}>📁</div>
      <div style={{ fontSize: THEME.fontSize.sm, color: THEME.text.secondary }}>
        拖拽图片到此处，或点击上传
      </div>
      {error && (
        <div style={{ fontSize: THEME.fontSize.xs, color: THEME.color.error, marginTop: 8 }}>
          {error}
        </div>
      )}
    </div>
  );
}
