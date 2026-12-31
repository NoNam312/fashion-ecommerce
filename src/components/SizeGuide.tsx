import type { ReactNode } from "react";
import type { SizeChart } from "@/lib/listings";

const label = (part: string) => {
  const words = part.replace(/([A-Z])/g, " $1").toLowerCase();
  return words[0]!.toUpperCase() + words.slice(1);
};

type Props = {
  sizes: readonly string[];
  chart: SizeChart | null;
  size: string | undefined;
  onSize: (size: string) => void;
  /** Goes between the sizes and their measurements. */
  children?: ReactNode;
};

/** Picks a size and marks its row in the garment's own measurements. It never suggests a size. */
export function SizeGuide({ sizes, chart, size, onSize, children }: Props) {
  const parts = [...new Set(Object.values(chart ?? {}).flatMap(Object.keys))];

  return (
    <section aria-label="Sizes" className="mt-10">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-3 font-medium">Size</legend>
        {sizes.map((each) => (
          <label key={each} className="size-choice">
            <input type="radio" name="size" className="sr-only" checked={size === each} onChange={() => onSize(each)} />
            {each}
          </label>
        ))}
      </fieldset>
      {children}
      {chart ? (
        <>
          <div className="mt-6 overflow-x-auto">
            <table className="size-table">
              <caption className="sr-only">Garment measurements in centimetres</caption>
              <thead>
                <tr>
                  <th scope="col">cm</th>
                  {parts.map((part) => (
                    <th key={part} scope="col">
                      {label(part)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sizes.map((each) => (
                  <tr key={each} data-chosen={size === each || undefined}>
                    <th scope="row">{each}</th>
                    {parts.map((part) => (
                      <td key={part}>{chart[each]?.[part] ?? "–"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-ink-muted">
            These are the garment&apos;s measurements, not your body&apos;s. Compare them with something you already own.
          </p>
        </>
      ) : (
        <p className="mt-4 text-ink-muted">Measurements to come. We will add them once we have measured a sample.</p>
      )}
    </section>
  );
}
