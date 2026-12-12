/** @type {import('next').NextConfig} */
const nextConfig = {
  // Mail libraries use Node built-ins; keep them out of the bundler.
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer"],
};

export default nextConfig;
