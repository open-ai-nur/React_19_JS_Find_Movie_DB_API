const wholeVotes = new Intl.NumberFormat("en-US");
const compactVotes = new Intl.NumberFormat("en-US", {
  notation: "compact",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatVoteCount(count: number) {
  if (count < 1_000) return wholeVotes.format(count);
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B`;
  return compactVotes.format(count);
}

export default function VoteCount({ count }: { count?: number | null }) {
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap"
      title={count == null ? "Vote count unavailable" : `${wholeVotes.format(count)} ${count === 1 ? "vote" : "votes"}`}
    >
      <span aria-hidden="true">•</span>
      <span>{count == null ? "N/A" : formatVoteCount(count)}</span>
    </span>
  );
}
