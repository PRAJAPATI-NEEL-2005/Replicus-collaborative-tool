import { useContext } from "react";
import { Link, NavLink } from "react-router-dom";
import { Dropdown } from "react-bootstrap";
import { BarChart3, LogOut, Search } from "lucide-react";
import { AuthContext } from "../context/AuthContext";
import { Avatar, Keys, mark, ThemeButton } from "./ui";

export const Brand = ({ to = "/home" }) => <Link to={to} className="brand"><img src={mark} alt="" />Replicus</Link>;

// The header of every page for people who are logged in, except the editor
const TopBar = ({ onSearch }) => {
  const { user, logout } = useContext(AuthContext);
  return (
    <header className="topbar site-bar no-print">
      <Brand />
      {user.role === "admin" && (
        <nav aria-label="Pages">
          <NavLink to="/home">My rooms</NavLink>
          <NavLink to="/analytics">Analytics</NavLink>
        </nav>
      )}
      <div className="ms-auto d-flex align-items-center gap-2">
        {onSearch && <button className="search-trigger" onClick={onSearch} aria-label="Open the command menu"><Search size={15} aria-hidden="true" /><span>Search or jump to</span><Keys keys="Mod+K" /></button>}
        <ThemeButton />
        <Dropdown align="end">
          <Dropdown.Toggle as="button" className="plain-toggle" aria-label="Your account"><Avatar id={user.id} name={user.name} size={36} /></Dropdown.Toggle>
          <Dropdown.Menu style={{ minWidth: 220 }}>
            <div className="px-2 py-1"><strong>{user.name}</strong><div className="small muted text-break">{user.email}</div></div>
            <Dropdown.Divider />
            {user.role === "admin" && <Dropdown.Item as={Link} to="/analytics"><BarChart3 size={16} className="me-2" />Analytics</Dropdown.Item>}
            <Dropdown.Item onClick={logout}><LogOut size={16} className="me-2" />Log out</Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown>
      </div>
    </header>
  );
};

export default TopBar;
