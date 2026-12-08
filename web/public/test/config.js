// The checker API. Port pinned in checker/config.py (API_PORT). On the local
// game port it runs separately; on the hosted game it is under /api.
window.CHECKER_API =
  location.port === "3946" ? `http://${location.hostname}:3945` : `${location.origin}/api`;
