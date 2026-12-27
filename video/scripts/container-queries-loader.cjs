// Rewrites Recall's stylesheets so each device screen in the video lays out at its own width.
// Width media queries become container queries on the .device-screen element, and
// viewport units become container units. Nothing in Recall's own files changes.
module.exports = function containerQueries(source) {
  return source
    .replace(
      /@media\s*\(\s*(min|max)-width\s*:\s*([\d.]+px)\s*\)/g,
      "@container device ($1-width: $2)",
    )
    .replace(/(\d*\.?\d+)d?s?vw\b/g, "$1cqw")
    .replace(/(\d*\.?\d+)d?s?vh\b/g, "$1cqh");
};
