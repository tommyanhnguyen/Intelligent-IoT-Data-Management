export const SeriesMarker = ({
  cx, cy, stroke, strokeOpacity = 1, marker = 'circle', className,
}) => {
  if (marker === 'square') {
    return <rect className={className} x={cx - 3} y={cy - 3} width={6} height={6} fill={stroke} fillOpacity={strokeOpacity} />;
  }

  if (marker === 'triangle') {
    return <path className={className} d={`M ${cx} ${cy - 4} L ${cx + 4} ${cy + 3} L ${cx - 4} ${cy + 3} Z`} fill={stroke} fillOpacity={strokeOpacity} />;
  }

  if (marker === 'diamond') {
    return <path className={className} d={`M ${cx} ${cy - 4} L ${cx + 4} ${cy} L ${cx} ${cy + 4} L ${cx - 4} ${cy} Z`} fill={stroke} fillOpacity={strokeOpacity} />;
  }

  if (marker === 'cross') {
    return <path className={className} d={`M ${cx - 3} ${cy - 3} L ${cx + 3} ${cy + 3} M ${cx + 3} ${cy - 3} L ${cx - 3} ${cy + 3}`} fill="none" stroke={stroke} strokeWidth={2} strokeOpacity={strokeOpacity} />;
  }

  return <circle className={className} cx={cx} cy={cy} r={3} fill={stroke} fillOpacity={strokeOpacity} />;
};

const SensorReadingDot = ({
  cx, cy, index, points, stroke, strokeOpacity, dataKey, payload, marker = 'circle', anomalyColor = '#dc2626',
}) => {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;

  if (payload[`__anomaly_${dataKey}`]) {
    return <circle cx={cx} cy={cy} r={6} fill={anomalyColor} stroke="#ffffff" strokeWidth={2} />;
  }

  // A reading surrounded by gaps has no line segment to make it visible.
  if (Number.isFinite(points[index - 1]?.y) || Number.isFinite(points[index + 1]?.y)) {
    return null;
  }

  return (
    <SeriesMarker
      cx={cx}
      cy={cy}
      stroke={stroke}
      strokeOpacity={strokeOpacity}
      marker={marker}
      className="sensor-reading-dot"
    />
  );
};

export default SensorReadingDot;
