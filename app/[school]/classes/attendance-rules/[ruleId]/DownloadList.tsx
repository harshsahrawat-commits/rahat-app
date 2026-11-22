"use client";

/**
 * The shortage list's download button: the page hands it the CSV file it
 * made from the same list it shows (lib/attendance-rules/shortage.ts,
 * shortageCsv), and the press saves it, with no second read.
 */
export default function DownloadList({ csv, fileName, label }: { csv: string; fileName: string; label: string }) {
  function download() {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // The browser has taken the file by now; the address is let go a little later for slow ones.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  return (
    <button
      type="button"
      onClick={download}
      className="inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-5 py-2.5 text-[18px] cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
    >
      {label}
    </button>
  );
}
