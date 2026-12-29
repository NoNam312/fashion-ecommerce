import { FitRoomStage } from "@/components/FitRoomStage";

export default function FitRoomPage() {
  return (
    <main className="relative flex h-svh min-h-120 flex-col gap-3 p-5 sm:justify-between sm:p-10">
      <h1 className="z-10 text-3xl leading-none font-bold tracking-tight lg:text-5xl">Y2K Fit Room</h1>
      <div className="min-h-0 flex-1 sm:absolute sm:inset-0">
        <FitRoomStage />
      </div>
      <div className="z-10 flex flex-col gap-1 text-sm sm:flex-row sm:items-end sm:justify-between lg:text-base">
        <p className="sm:max-w-[30%]">
          Dress a 3D character in real pieces and see how the whole fit works together.
        </p>
        <p className="text-ink-muted sm:max-w-[30%] sm:text-right">In development. Nothing is for sale yet.</p>
      </div>
    </main>
  );
}
