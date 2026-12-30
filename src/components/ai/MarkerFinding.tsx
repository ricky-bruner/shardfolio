"use client";

import { useState } from "react";
import { type AiFinding, type AiTool, IMAGE_FROM, type ImageFrom, MIN_IMAGE, toolLabel } from "@/lib/aiReports";

const FIELD = "w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent";

/** What to know before trusting a marker. Goes wherever one is shown. */
export function MarkerWarning() {
  return (
    <div className="mt-3 rounded-lg bg-paper p-3 text-sm">
      <p className="font-semibold">Take this with a grain of salt</p>
      <p className="mt-1">
        AI detection tools can be flawed, and they do get it wrong, including on art made entirely by a person. This
        isn&rsquo;t proof, and it can&rsquo;t show how much of the work was AI, if any.
      </p>
      <p className="mt-1">
        Image quality matters too. A small, blurry or heavily compressed copy can have noise that a tool mistakes for AI,
        so only results from high-quality images mean much.
      </p>
    </div>
  );
}

/** Every detail of the check. */
export function FindingDetails({ tool, finding: f }: { tool: AiTool | null; finding: AiFinding }) {
  const rows: [string, string][] = [
    ["Tool", tool === "other" ? (f.tool_name ?? "Another tool") : (toolLabel(tool) ?? "")],
    ["What it reported", f.result],
    ["Image checked", `${f.width.toLocaleString("en-US")} × ${f.height.toLocaleString("en-US")} pixels`],
    ["Image from", IMAGE_FROM[f.image_from]],
    // Noon, so no time zone moves it to another day.
    ["Checked on", new Date(`${f.checked_on}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })],
  ];
  return (
    <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export type FindingDraft = {
  tool_name: string;
  result: string;
  image_from: ImageFrom | "";
  width: string;
  height: string;
  checked_on: string;
};
const draftOf = (f: AiFinding | null): FindingDraft => ({
  tool_name: f?.tool_name ?? "",
  result: f?.result ?? "",
  image_from: f?.image_from ?? "",
  width: f ? String(f.width) : "",
  height: f ? String(f.height) : "",
  checked_on: f?.checked_on ?? "",
});

/** The details being typed in, and what to send (null until they're all there). */
export function useFinding(start: AiFinding | null, tool: AiTool | null) {
  const [draft, setDraft] = useState(() => draftOf(start));
  const { image_from: from, tool_name, ...rest } = draft;
  const finding: AiFinding | null =
    from && rest.result.trim() && rest.width && rest.height && rest.checked_on
      ? {
          ...(tool === "other" ? { tool_name: tool_name.trim() } : {}),
          result: rest.result.trim(),
          image_from: from,
          width: Number(rest.width),
          height: Number(rest.height),
          checked_on: rest.checked_on,
        }
      : null;
  return { draft, setDraft, finding };
}

export function FindingFields({
  tool,
  draft: d,
  onChange,
}: {
  tool: AiTool | null;
  draft: FindingDraft;
  onChange: (d: FindingDraft) => void;
}) {
  const set = (patch: Partial<FindingDraft>) => onChange({ ...d, ...patch });
  const longest = Math.max(Number(d.width) || 0, Number(d.height) || 0);
  const small = !!d.width && !!d.height && longest < MIN_IMAGE;
  const size = (key: "width" | "height", label: string) => (
    <label className="block text-sm font-semibold">
      {label}
      <input
        inputMode="numeric"
        required
        pattern="[1-9][0-9]{0,4}"
        title="A number of pixels"
        value={d[key]}
        onChange={(e) => set({ [key]: e.target.value.trim() })}
        className={`${FIELD} mt-1 h-11 font-normal`}
      />
    </label>
  );
  return (
    <div className="space-y-4">
      {tool === "other" && (
        <label className="block text-sm font-semibold">
          Name of the tool
          <input
            required
            minLength={2}
            maxLength={80}
            value={d.tool_name}
            onChange={(e) => set({ tool_name: e.target.value })}
            className={`${FIELD} mt-1 h-11 font-normal`}
          />
        </label>
      )}
      <label className="block text-sm font-semibold">
        What the tool reported, word for word
        <input
          required
          minLength={3}
          maxLength={300}
          value={d.result}
          onChange={(e) => set({ result: e.target.value })}
          className={`${FIELD} mt-1 h-11 font-normal`}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          Where the image came from
          <select
            required
            value={d.image_from}
            onChange={(e) => set({ image_from: e.target.value as ImageFrom | "" })}
            className={`${FIELD} select-pill mt-1 h-11 font-normal`}
          >
            <option value="">Pick one</option>
            {Object.entries(IMAGE_FROM).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-semibold">
          When it was checked
          <input
            type="date"
            required
            min="2022-01-01"
            value={d.checked_on}
            onChange={(e) => set({ checked_on: e.target.value })}
            className={`${FIELD} mt-1 h-11 font-normal`}
          />
        </label>
        {size("width", "Image width, in pixels")}
        {size("height", "Image height, in pixels")}
      </div>
      <p className={`text-sm ${small ? "text-red-600" : "text-muted"}`} role={small ? "alert" : undefined}>
        {small ? "That image is too small to trust. " : ""}
        Use the best copy you can find, at least {MIN_IMAGE.toLocaleString("en-US")} pixels on its longer side. Don&rsquo;t
        use a screenshot or an enlarged copy: noise from low quality can look like AI to a tool.
      </p>
    </div>
  );
}
