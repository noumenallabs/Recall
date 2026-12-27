import { MAKER_NAME, NOUMENAL_MARK_SRC } from "../../lib/brand";

/**
 * "Noumenal Labs" as a small maker's mark. Shows the mark image beside the name only once
 * NOUMENAL_MARK_SRC is set; the image is decorative because the name is always written out.
 */
export function MakerMark({ className }: { className?: string }) {
  return (
    <span className={className ? `maker-mark ${className}` : "maker-mark"}>
      {NOUMENAL_MARK_SRC ? (
        <img
          src={NOUMENAL_MARK_SRC}
          alt=""
          aria-hidden="true"
          width={14}
          height={14}
          className="maker-mark__img"
        />
      ) : null}
      {MAKER_NAME}
    </span>
  );
}
