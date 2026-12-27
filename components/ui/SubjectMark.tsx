import type { CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Baby,
  Bone,
  Brain,
  Ear,
  Eye,
  FingerprintPattern,
  FlaskConical,
  Germ,
  Hand,
  HeartPulse,
  Microscope,
  Pill,
  Radiation,
  Scissors,
  Skull,
  Stethoscope,
  Syringe,
  UsersRound,
  Venus,
} from "lucide-react";
import { cx } from "./cx";

/** Glyph and colour token per subject. Colours live in globals.css as --subject-*; see DESIGN.md. */
const SUBJECT_MARKS: Record<string, { Icon: LucideIcon; token: string }> = {
  Anatomy: { Icon: Skull, token: "anatomy" },
  Physiology: { Icon: HeartPulse, token: "physiology" },
  Biochemistry: { Icon: FlaskConical, token: "biochemistry" },
  Pathology: { Icon: Microscope, token: "pathology" },
  Pharmacology: { Icon: Pill, token: "pharmacology" },
  Microbiology: { Icon: Germ, token: "microbiology" },
  "Forensic Medicine": { Icon: FingerprintPattern, token: "forensic-medicine" },
  "Community Medicine": { Icon: UsersRound, token: "community-medicine" },
  ENT: { Icon: Ear, token: "ent" },
  Ophthalmology: { Icon: Eye, token: "ophthalmology" },
  Medicine: { Icon: Stethoscope, token: "medicine" },
  Surgery: { Icon: Scissors, token: "surgery" },
  "Obstetrics & Gynaecology": {
    Icon: Venus,
    token: "obstetrics-and-gynaecology",
  },
  Pediatrics: { Icon: Baby, token: "paediatrics" },
  Paediatrics: { Icon: Baby, token: "paediatrics" },
  Orthopaedics: { Icon: Bone, token: "orthopaedics" },
  Dermatology: { Icon: Hand, token: "dermatology" },
  Psychiatry: { Icon: Brain, token: "psychiatry" },
  Anaesthesia: { Icon: Syringe, token: "anaesthesia" },
  Radiology: { Icon: Radiation, token: "radiology" },
};

export function hasSubjectMark(subject: string): boolean {
  return subject in SUBJECT_MARKS;
}

export type SubjectMarkProps = {
  subject: string;
  /** Box size in px: 34 in list rows, 56 on a subject page header. */
  size?: number;
  className?: string;
};

/**
 * The subject logo: the subject's glyph in its own colour with a short pen stroke under it, like a
 * margin note. Decorative only: always render the subject's name as text beside it.
 */
export function SubjectMark({
  subject,
  size = 34,
  className,
}: SubjectMarkProps) {
  const mark = SUBJECT_MARKS[subject];
  if (!mark) return null;
  const { Icon, token } = mark;
  const style = {
    width: size,
    height: size,
    color: `var(--subject-${token})`,
  } as CSSProperties;
  return (
    <span
      className={cx("ui-subject-mark", className)}
      style={style}
      aria-hidden="true"
    >
      <Icon
        size={Math.round(size * 0.8)}
        strokeWidth={1.75}
        focusable="false"
      />
      <svg
        width={Math.round(size * 0.7)}
        height="4"
        viewBox="0 0 28 4"
        focusable="false"
      >
        <path
          d="M1 2.6c6-1.4 13-1.8 26-.9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
