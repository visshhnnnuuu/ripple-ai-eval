export default function Logo({ compact = false }: { compact?: boolean }) {
  return <div className="app-logo"><div className="brand-mark"><i /><i /><i /><b /></div>{!compact && <><span>RIPPLE</span><small>AI OBSERVABILITY</small></>}</div>;
}
