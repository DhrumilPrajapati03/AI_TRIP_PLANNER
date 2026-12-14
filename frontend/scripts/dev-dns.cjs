// Development-only: resolve *.neon.tech through Cloudflare DNS (1.1.1.1).
// Some ISP routers (e.g. JioFiber) refuse DNS queries for *.neon.tech. Only Neon
// hostnames are redirected; every other lookup uses the system resolver unchanged.
// Never use this in production.
//
//   npm run dev:dns        (runs `next dev` with this file preloaded in every process)

const dns = require("node:dns");

const SUFFIX = ".neon.tech";
const resolver = new dns.Resolver();
resolver.setServers(["1.1.1.1", "1.0.0.1"]);
const systemLookup = dns.lookup;

function neonLookup(hostname, options, callback) {
  if (typeof options === "function") {
    callback = options;
    options = {};
  } else if (typeof options === "number") {
    options = { family: options };
  }
  options = options || {};
  const name = typeof hostname === "string" ? hostname.replace(/\.$/, "").toLowerCase() : "";
  const family = options.family === "IPv4" ? 4 : options.family === "IPv6" ? 6 : options.family || 0;
  if (!name.endsWith(SUFFIX) || family === 6) {
    return systemLookup.call(dns, hostname, options, callback);
  }
  resolver.resolve4(name, (error, addresses) => {
    if (error || !addresses.length) {
      // Fall back to the system resolver so its normal error surfaces.
      return systemLookup.call(dns, hostname, options, callback);
    }
    if (options.all) {
      callback(null, addresses.map((address) => ({ address, family: 4 })));
    } else {
      callback(null, addresses[0], 4);
    }
  });
}

dns.lookup = neonLookup;
dns.promises.lookup = (hostname, options) =>
  new Promise((resolve, reject) =>
    neonLookup(hostname, options || {}, (error, address, family) => {
      if (error) reject(error);
      else resolve(Array.isArray(address) ? address : { address, family });
    }),
  );

if (require.main === module) {
  const { spawn } = require("node:child_process");
  const path = require("node:path");
  const preload = `--require "${__filename.replace(/\\/g, "/")}"`;
  const env = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ""} ${preload}`.trim() };
  const nextBin = path.join(__dirname, "..", "node_modules", "next", "dist", "bin", "next");
  console.log("dev-dns: resolving *.neon.tech via 1.1.1.1 (development only)");
  const child = spawn(process.execPath, [nextBin, "dev", ...process.argv.slice(2)], { stdio: "inherit", env });
  child.on("exit", (code, signal) => process.exit(signal ? 1 : code ?? 0));
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
}
