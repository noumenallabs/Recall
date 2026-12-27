"use client";

import { useRef } from "react";
import type { ChangeEvent, MouseEvent } from "react";
import { Button, type ButtonProps } from "./Button";

export type FileUploadButtonProps = Omit<ButtonProps, "onChange"> & {
  accept?: string;
  inputId?: string;
  onFileSelect: (file: File) => void | Promise<void>;
};

export function FileUploadButton({
  accept,
  inputId,
  onFileSelect,
  onClick,
  disabled,
  loading = false,
  type = "button",
  ...buttonProps
}: FileUploadButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    onClick?.(event);
    if (event.defaultPrevented || disabled || loading) return;
    inputRef.current?.click();
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void onFileSelect(file);
  }

  return (
    <>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        hidden
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled || loading}
        onChange={handleChange}
      />
      <Button
        type={type}
        disabled={disabled}
        loading={loading}
        onClick={handleClick}
        {...buttonProps}
      />
    </>
  );
}
