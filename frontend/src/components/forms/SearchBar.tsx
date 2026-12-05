import { Search } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { TONES, fieldClass, type Tone } from "@/components/ui/Tones";

export function SearchBar({
  value,
  onChange,
  placeholder,
  tone = "accent",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  tone?: Tone;
}) {
  return (
    <div className="relative">
      <Search
        className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${TONES[tone].text}`}
      />
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={fieldClass(tone, "h-11 w-full pl-10")}
        aria-label={placeholder}
      />
    </div>
  );
}