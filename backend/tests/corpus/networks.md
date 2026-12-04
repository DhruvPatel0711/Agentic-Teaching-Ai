# How the Internet Works

## DNS

The Domain Name System translates human-readable names such as example.com into IP addresses. When a browser needs an address it asks a recursive resolver, usually run by the internet provider. If the resolver has no cached answer it asks a root server, which points to the server for the top-level domain such as .com, which in turn points to the authoritative name server for the domain. The answer is cached for a period set by its time to live (TTL), so repeated lookups are fast.

## TCP three-way handshake

Before sending data, TCP sets up a connection with a three-way handshake. The client sends a SYN segment carrying its initial sequence number. The server replies with SYN-ACK, acknowledging that number and sending its own. The client finishes with an ACK. Both sides now agree on sequence numbers, which let TCP detect lost or reordered segments and retransmit them. This is why TCP is called reliable, and also why opening a connection costs one full round trip before any data flows.

## UDP

UDP is a connectionless protocol. It has no handshake, no retransmission and no ordering guarantee, so it adds very little delay. Applications choose UDP when fresh data matters more than complete data: live video calls, online games and voice chat tolerate a lost packet but not waiting for it. DNS queries also usually travel over UDP because a single small request and reply is enough.

## HTTP

HTTP is the request and response protocol of the web. A client sends a method such as GET to read a resource or POST to submit data, plus headers. The server answers with a status code: 200 means success, 404 means the resource was not found, and 500 means a server error. HTTP is stateless, so each request stands alone; websites use cookies to remember who a visitor is between requests.

## TLS and HTTPS

TLS encrypts traffic between client and server. During the handshake the server proves its identity with a certificate signed by a trusted authority. Client and server then use asymmetric cryptography to agree on a shared secret, and switch to fast symmetric encryption for the actual data. HTTPS is simply HTTP carried inside a TLS connection.

## IP addressing and routing

IPv4 addresses are 32 bits long and IPv6 addresses are 128 bits long. Addresses are grouped into subnets. Routers forward each packet toward its destination by consulting a routing table. Inside one organisation, routing protocols exchange routes automatically; between organisations the Border Gateway Protocol (BGP) exchanges reachability information between autonomous systems, which are networks under one administrative control.

## Congestion control

TCP slows down when the network is congested. A new connection begins in slow start, doubling its sending window every round trip. After it detects packet loss, which is taken as a sign of congestion, it uses additive increase and multiplicative decrease (AIMD): it grows the window by one segment per round trip and halves it when loss occurs. This keeps many flows sharing a link roughly fair.

## Network address translation

Home and office networks use private addresses such as 192.168.1.20 that cannot be routed on the public internet. A NAT router rewrites the source address of outgoing packets to its single public address and remembers which internal device and port each connection belongs to, so replies can be sent back to the right device. This lets many devices share one public IP address.
