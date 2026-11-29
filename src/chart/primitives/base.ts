import type { CanvasRenderingTarget2D } from 'fancy-canvas';
import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';

export interface MediaScope {
  context: CanvasRenderingContext2D;
  mediaSize: { width: number; height: number };
}

/** A pane view whose renderer draws in CSS-pixel (media) coordinates. */
export class MediaView implements IPrimitivePaneView {
  private readonly r: IPrimitivePaneRenderer;

  constructor(draw: (s: MediaScope) => void, private readonly z: PrimitivePaneViewZOrder = 'normal') {
    this.r = {
      draw: (target: CanvasRenderingTarget2D) => target.useMediaCoordinateSpace((s) => draw(s as MediaScope)),
    };
  }

  zOrder(): PrimitivePaneViewZOrder {
    return this.z;
  }

  renderer(): IPrimitivePaneRenderer {
    return this.r;
  }
}

/** Shared attach/detach plumbing for series primitives. */
export abstract class BasePrimitive implements ISeriesPrimitive<Time> {
  protected chart: IChartApi | null = null;
  protected series: ISeriesApi<SeriesType> | null = null;
  private requestUpdateFn: (() => void) | null = null;

  attached(p: SeriesAttachedParameter<Time>): void {
    this.chart = p.chart as IChartApi;
    this.series = p.series;
    this.requestUpdateFn = p.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdateFn = null;
  }

  requestUpdate(): void {
    this.requestUpdateFn?.();
  }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
