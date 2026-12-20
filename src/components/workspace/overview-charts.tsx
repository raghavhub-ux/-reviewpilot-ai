"use client";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  Cell,
  PieChart,
  Pie,
} from "recharts";
const tooltip = {
  background: "var(--panel)",
  border: "1px solid var(--line)",
  borderRadius: 8,
  fontSize: 12,
  color: "var(--fg)",
};
export function ActivityChart({
  metric,
  series,
}: {
  metric: string;
  series: { label: string; Reviews: number; Issues: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={series}
        margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
      >
        <defs>
          <linearGradient id="activity" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--brand)" stopOpacity=".3" />
            <stop offset="100%" stopColor="var(--brand)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <CartesianGrid
          vertical={false}
          stroke="var(--line)"
          strokeDasharray="4 4"
        />
        <XAxis
          dataKey="label"
          axisLine={false}
          tickLine={false}
          tickMargin={10}
          minTickGap={18}
          stroke="var(--muted)"
        />
        <YAxis
          width={26}
          axisLine={false}
          tickLine={false}
          allowDecimals={false}
          stroke="var(--muted)"
        />
        <Tooltip contentStyle={tooltip} />
        <Area
          dataKey={metric}
          type="monotone"
          stroke="var(--brand)"
          strokeWidth={2.5}
          dot={{ fill: "var(--panel)", r: 3 }}
          fill="url(#activity)"
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
export function SeverityChart({
  breakdown,
}: {
  breakdown: { name: string; value: number; fill: string }[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={breakdown}
          dataKey="value"
          innerRadius={55}
          outerRadius={70}
          paddingAngle={3}
          stroke="none"
          isAnimationActive={false}
        >
          {breakdown.map((b) => (
            <Cell key={b.name} fill={b.fill} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}
