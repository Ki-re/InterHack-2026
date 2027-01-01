import type { MouseEventHandler } from "react";
import { Link } from "react-router-dom";

import logo from "@/assets/logo.png";

export function Logo({ to, onClick }: { to: string; onClick?: MouseEventHandler }) {
  return (
    <Link className="logo" to={to} onClick={onClick} aria-label="KeepInibsa">
      <img src={logo} alt="inibsa" width={94} height={30} />
      <span>KeepInibsa</span>
    </Link>
  );
}
