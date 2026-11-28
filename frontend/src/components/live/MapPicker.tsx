"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/primitives";
import type { MapPickerProps } from "./MapPickerInner";

const Inner = dynamic(() => import("./MapPickerInner"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

export function MapPicker(props: MapPickerProps) {
  return <Inner {...props} />;
}
export type { MapPickerProps };
