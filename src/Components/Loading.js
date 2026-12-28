import { Spinner } from "react-bootstrap";

const Loading = ({ text = "Loading…" }) => (
  <div className="page d-flex flex-column align-items-center justify-content-center gap-3" role="status">
    <Spinner variant="primary" aria-hidden="true" />
    <span className="muted">{text}</span>
  </div>
);

export default Loading;
