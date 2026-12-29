import { editionName } from "@/lib/editions";
import { nameplateLine, plateSize, type WallPlate } from "@/lib/editionWall";
import { Plate } from "./EditionWall";

/** A collector's centerpiece, lit from above: the top of their page while it's on Limited Editions. */
export function EditionSpotlight({ plate }: { plate: WallPlate }) {
  const { w, h } = plateSize(plate.edition);
  return (
    <>
      <div className="flex h-80 items-center justify-center bg-[radial-gradient(closest-side,rgb(255_246_222/0.3),transparent)] md:h-96 xl:h-[26rem]">
        <div className={w > h ? "w-4/5 max-w-[28rem]" : "h-[92%]"} style={{ aspectRatio: `${w} / ${h}` }}>
          <Plate edition={plate.edition} dark={false} />
        </div>
      </div>
      <p className="mt-3 text-center text-sm">
        <b className="font-semibold">{editionName(plate.edition)}</b>
        <span className="block text-xs text-white/60">{nameplateLine(plate)}</span>
      </p>
    </>
  );
}
