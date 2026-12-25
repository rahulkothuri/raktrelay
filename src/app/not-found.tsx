import Link from "next/link";
export default function NotFound() { return <div className="narrow stack"><h1>We could not find this page</h1><p className="lead">The link may be old or incomplete.</p><Link className="btn main" href="/find">Find blood</Link></div>; }
