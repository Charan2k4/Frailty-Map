/* eslint-disable @next/next/no-img-element -- media addresses are entered in Supabase, so the host is not known in advance */
import type { Exercise } from "@/types/api";

type Point = [number, number];
interface Pose {
  head: Point;
  body: Point[];
  arm: Point[];
  leg: Point[];
}

const sitting: Pose = {
  head: [44, 26],
  body: [[42, 38], [40, 72]],
  arm: [[42, 46], [54, 58], [62, 66]],
  leg: [[40, 72], [68, 72], [68, 100]],
};

/** Placeholder drawings: starting position, then finishing position. */
const poses: Record<string, [Pose, Pose]> = {
  "sit-to-stand": [
    sitting,
    { head: [62, 12], body: [[62, 24], [62, 60]], arm: [[62, 32], [70, 44], [68, 56]], leg: [[62, 60], [64, 80], [62, 100]] },
  ],
  "seated-knee-extension": [sitting, { ...sitting, leg: [[40, 72], [68, 72], [96, 74]] }],
  "seated-marching": [sitting, { ...sitting, leg: [[40, 72], [66, 56], [68, 84]] }],
};

const line = (points: Point[]) => points.map((p) => p.join(",")).join(" ");

function Figure({ pose, x }: { pose: Pose; x: number }) {
  return (
    <g transform={`translate(${x} 0)`} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M26 40V100M26 78H60V100" stroke="#8fa3bd" strokeWidth="5" />
      <g stroke="#0f4a96" strokeWidth="7">
        <circle cx={pose.head[0]} cy={pose.head[1]} r="8" fill="#0f4a96" stroke="none" />
        <polyline points={line(pose.body)} />
        <polyline points={line(pose.leg)} />
        <polyline points={line(pose.arm)} strokeWidth="5" />
      </g>
    </g>
  );
}

export function ExercisePicture({ exercise }: { exercise: Exercise }) {
  const box = "aspect-[2/1] w-full rounded-xl bg-primary-soft object-cover";
  if (exercise.media_type === "video" && exercise.media_url) {
    return <video className={box} controls preload="metadata" src={exercise.media_url} aria-label={`${exercise.name} video`} />;
  }
  if (exercise.media_type === "image" && exercise.media_url) {
    return <img className={box} src={exercise.media_url} alt={`How to do ${exercise.name}`} loading="lazy" />;
  }
  const pair = poses[exercise.slug] ?? [sitting, sitting];
  return (
    <svg viewBox="0 0 240 120" className={box} role="img" aria-label={`${exercise.name}: start and finish positions`}>
      <Figure pose={pair[0]} x={5} />
      <path d="M112 58h16m-6-7 7 7-7 7" fill="none" stroke="#44526a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <Figure pose={pair[1]} x={125} />
    </svg>
  );
}
