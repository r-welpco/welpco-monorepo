import Image from "next/image";

export function AdminBrand() {
  return (
    <span className="admin-brand">
      <Image className="full-logo" src="/welpco.svg" width={124} height={50} alt="Welpco" loading="eager" unoptimized />
      <Image className="mini-logo" src="/mark.svg" width={30} height={30} alt="Welpco" loading="eager" unoptimized />
      <span>Admin</span>
    </span>
  );
}
