"use client";
import {
  ComposedChart,
  Line,
  Bar,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import type { Analytics } from "@/lib/analytics";
export default function TrendChart({ report }: { report: Analytics }) {
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <ComposedChart
        data={report.history}
        margin={{ top: 5, right: 0, left: 0, bottom: 0 }}
      >
        <CartesianGrid
          vertical={false}
          strokeDasharray="4 4"
          stroke="var(--line)"
        />
        <XAxis
          dataKey="day"
          tickFormatter={(s: string) => s.slice(5)}
          axisLine={false}
          tickLine={false}
          minTickGap={16}
          stroke="var(--muted)"
        />
        <YAxis
          yAxisId="score"
          domain={[0, 100]}
          axisLine={false}
          tickLine={false}
          width={32}
          stroke="var(--muted)"
        />
        <YAxis
          yAxisId="count"
          orientation="right"
          allowDecimals={false}
          axisLine={false}
          tickLine={false}
          width={28}
          stroke="var(--muted)"
        />
        <Tooltip
          contentStyle={{
            background: "var(--panel)",
            border: "1px solid var(--line)",
            borderRadius: 8,
          }}
          cursor={{ fill: "var(--surface)" }}
        />
        <Bar
          yAxisId="count"
          dataKey="reviews"
          name="Reviews"
          fill="var(--info)"
          fillOpacity={0.38}
          maxBarSize={30}
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        />
        <Line
          yAxisId="score"
          dataKey="score"
          name="Score"
          stroke="var(--brand)"
          strokeWidth={2.5}
          dot={{ r: 3, fill: "var(--panel)" }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
