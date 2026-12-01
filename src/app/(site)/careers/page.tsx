import { Prose } from "@/components/marketing";

const roles = [
  ["Protocol engineer", "Anchor programs for the complete-set book and the combo vault."],
  ["Market design", "Collateral, fees, and which markets can share a combo."],
  ["Product engineer", "The trading app: tickets, books, and the combo slip."],
];

export default function CareersPage() {
  return (
    <Prose title="Careers" lede="Bagwork is a small market structure project. These are the seats that matter.">
      <ul>
        {roles.map(([title, copy]) => (
          <li key={title}>
            <strong className="text-white">{title}.</strong> {copy}
          </li>
        ))}
      </ul>
    </Prose>
  );
}
