"use client";
import { useFormStatus } from "react-dom";

export function LabSubmit({ idle, busy }: { idle: string; busy: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="lab-primary" type="submit" disabled={pending}>
      {pending ? busy : idle}
    </button>
  );
}
