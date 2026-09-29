export function getContrastingForeground(hexColor: string): "#111111" | "#FFFFFF" {
  if (!/^#[0-9a-fA-F]{6}$/.test(hexColor)) return "#FFFFFF";
  const channels = [1, 3, 5].map((index) => parseInt(hexColor.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
  return luminance > 0.179 ? "#111111" : "#FFFFFF";
}
