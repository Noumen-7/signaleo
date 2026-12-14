export default function Loading() {
  return (
    <div className="track-shell">
      <div className="track-enter" aria-live="polite" aria-busy="true">
        <div className="route-loading-bar" />
        <p className="muted small" style={{ marginTop: '1rem' }}>
          Ouverture du suivi…
        </p>
      </div>
    </div>
  );
}
