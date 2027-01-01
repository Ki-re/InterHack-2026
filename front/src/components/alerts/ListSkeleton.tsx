/** Skeleton rows while the signed-in alert list loads (D568). */
export function ListSkeleton() {
  return (
    <>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="row" aria-hidden="true">
          <i className="sk" style={{ width: 72, height: 44, borderRadius: 12 }} />
          <div>
            <i className="sk" style={{ width: "55%", height: 18 }} />
            <i className="sk" style={{ width: "85%", marginTop: 10 }} />
          </div>
        </div>
      ))}
    </>
  );
}
