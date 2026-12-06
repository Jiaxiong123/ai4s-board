// 本机 CONNECT 代理，只听 127.0.0.1。这台 Mac 的系统 DNS 把公网域名解析成 198.18.0.0/15（本地 fake-ip），
// 采集的地址检查会拒绝这段；经这里按域名连出去，才会走系统的分流。配合 EGRESS_PIN_DNS=false。
// 这里只拦得住直接写成内网 IP 的目标：域名在这台机器上都解析成 198.18.x，真正的地址由系统代理去查。
// 要挡住「域名先解析成公网、再换成内网」（DNS rebinding），得在系统代理的规则里拒绝内网网段。
import dns from "node:dns";
import http from "node:http";
import net from "node:net";

const host = "127.0.0.1";
const port = Number(process.env.CONNECT_PROXY_PORT || 8899);
const internal = new net.BlockList();
for (const [address, prefix] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["224.0.0.0", 3]]) internal.addSubnet(address, prefix);

const server = http.createServer((_req, res) => {
  res.writeHead(405);
  res.end();
});

server.on("connect", (req, socket) => {
  const refuse = () => socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
  socket.on("error", () => socket.destroy());
  const [name, rawPort] = String(req.url ?? "").split(":");
  const destPort = Number(rawPort);
  if (!name || (destPort !== 80 && destPort !== 443)) return refuse();
  dns.lookup(name, { family: 4 }, (error, address) => {
    if (error || internal.check(address)) return refuse();
    const upstream = net.connect(destPort, address);
    const fail = () => {
      socket.destroy();
      upstream.destroy();
    };
    upstream.setTimeout(60_000, fail);
    upstream.once("error", fail);
    socket.once("close", fail);
    upstream.once("connect", () => {
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
  });
});

server.listen(port, host, () => {
  console.log(`connect proxy http://${host}:${port}`);
});
