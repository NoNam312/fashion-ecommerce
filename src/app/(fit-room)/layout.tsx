import { FitRoomStage } from "@/components/FitRoomStage";
import { TEST_GARMENTS } from "@/lib/garments";
import { previewing } from "@/lib/preview";

/** One character for every page inside, so going from piece to piece never reloads or undresses it. */
export default function FitRoomLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="fit-room relative overflow-x-clip text-[0.8125rem] leading-snug sm:text-sm">
      <div className="fit-room-track">
        <div className="fit-room-stage">
          <FitRoomStage garments={previewing ? TEST_GARMENTS : []} />
        </div>
      </div>
      {children}
    </main>
  );
}
