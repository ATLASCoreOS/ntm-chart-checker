import { correctionView } from "@/lib/excerpt";

// The wording of a notice, section by section
export default function NoticeText({ item, showSubject = true }) {
  const { subject, source, sections } = correctionView(item);
  return (
    <>
      {((showSubject && subject) || source) && (
        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 space-y-0.5">
          {showSubject && subject && (
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{subject}</p>
          )}
          {source && (
            <p className="text-2xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-400">Source</span> {source}
            </p>
          )}
        </div>
      )}
      {sections.map((section, i) => (
        <div key={i} className="border-t border-slate-100 dark:border-slate-800">
          {section.chart && (
            <div className="px-4 py-1.5 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-baseline gap-x-3">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 font-mono">
                Chart {section.chart}
              </span>
              {section.panel && (
                <span className="text-2xs text-slate-500 dark:text-slate-400">{section.panel}</span>
              )}
              {(section.previousUpdate || section.datum) && (
                <span className="text-2xs text-slate-400">
                  {section.previousUpdate && `Prev: ${section.previousUpdate}`}
                  {section.previousUpdate && section.datum && " · "}
                  {section.datum}
                </span>
              )}
            </div>
          )}
          {section.text && (
            <div className="px-4 py-2.5">
              <pre className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words font-[inherit] leading-relaxed m-0">
                {section.text}
              </pre>
            </div>
          )}
        </div>
      ))}
      {sections.some((s) => s.text.includes("[symbol]")) && (
        <p className="px-4 pb-2.5 text-2xs text-slate-400 dark:text-slate-500">
          [symbol] marks a chart symbol that can&apos;t be shown as text — see the NtM page.
        </p>
      )}
    </>
  );
}
