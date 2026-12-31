import { Spinner } from "react-bootstrap";
import { mark } from "./ui";

const Loading = ({ text = "Loading…" }) => (
  <div className="page d-flex flex-column align-items-center justify-content-center gap-3 p-4 text-center" role="status">
    <img src={mark} alt="" width={72} height={72} />
    <span className="muted d-inline-flex align-items-center gap-2"><Spinner size="sm" aria-hidden="true" />{text}</span>
  </div>
);

export default Loading;
