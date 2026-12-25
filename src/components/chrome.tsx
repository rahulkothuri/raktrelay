"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, Logo } from "./art";
import { backend, onSignedIn } from "./client";

const PAGES = [["/find", "Find blood"], ["/talk", "Talk to us"], ["/camps", "Blood camps"], ["/circles", "Circles"], ["/donate", "Give blood"]] as const;
/** On phones, Home comes first and Talk sits in the middle, where a thumb reaches it. */
const TABS = [["/", "Home", "home"], ["/find", "Find", "drop"], ["/talk", "Talk", "mic"], ["/camps", "Camps", "cal"], ["/donate", "Give", "user"]] as const;
export function Header() {
  const path = usePathname(), [signedIn, setIn] = useState(false);
  useEffect(() => {
    let told = false; // news of a sign-in beats an older check that is still on its way
    const stop = onSignedIn((yes) => { told = true; setIn(yes); });
    backend().auth.getSession().then(({ data }) => { if (!told) setIn(!!data.session); }).catch(() => {});
    return () => { told = true; stop(); };
  }, [path]);
  return (
    <header className="top">
      <Link href="/" className="logo"><Logo /></Link>
      <nav aria-label="Main">{PAGES.map(([href, name]) => <Link key={href} href={href} aria-current={path === href || (href === "/circles" && /^\/(circles\/|g\/)/.test(path)) || (href === "/camps" && /^\/(camps\/|c\/)/.test(path)) ? "page" : undefined}>{name}</Link>)}</nav>
      <Link href="/donate" className="btn line sm">{signedIn ? "My page" : "Sign in"}</Link>
    </header>
  );
}
export function Tabs() {
  const path = usePathname();
  return <nav className="tabs" aria-label="Main, phone">{TABS.map(([href, name, icon]) => <Link key={href} href={href} className={href === "/talk" ? "mid" : undefined} aria-current={path === href || (href === "/camps" && /^\/(camps\/host$|c\/)/.test(path)) || (href === "/donate" && /^\/(circles|g\/)/.test(path)) ? "page" : undefined}><span><Icon name={icon} size={href === "/talk" ? 27 : 23} /></span>{name}</Link>)}</nav>;
}
