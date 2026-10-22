// The "About these numbers" box behind the home page's View source, in both of the website's designs.
import ButtonOutline from "./ButtonOutline";

export default function StatisticsSource() {
  return (
    <dialog id="statistics-source-dialog" aria-labelledby="statistics-source-title">
      <h2 id="statistics-source-title">
        {"About these numbers"}
      </h2>
      <p>
        {"National figures from the Ministry of Education’s "}
        <strong>
          {"UDISE+ 2024–25"}
        </strong>
        {" report, covering pre-primary to higher secondary schools."}
      </p>
      <table className="statistics-detail">
        <caption>
          {"Reported national totals, 2024–25"}
        </caption>
        <tbody>
          <tr>
            <th scope="row">
              {"Student enrolments"}
            </th>
            <td>
              {"24,69,32,680"}
            </td>
          </tr>
          <tr>
            <th scope="row">
              {"Teachers"}
            </th>
            <td>
              {"1,01,22,420"}
            </td>
          </tr>
          <tr>
            <th scope="row">
              {"Non-teaching staff"}
            </th>
            <td>
              {"7,19,247"}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        {"Dividing the teacher total by the non-teaching staff total gives about 14.07 teachers per non-teaching staff member, rounded here to "}
        <strong>
          {"1:14"}
        </strong>
        {"."}
      </p>
      <p>
        {"Enrolment counts registered students. Non-teaching staff is the report’s broad category. The ratio describes the national totals; individual schools differ."}
      </p>
      <p>
        {"See "}
        <strong>
          {"Table 1, page 28"}
        </strong>
        {" for enrolments and teachers, and "}
        <strong>
          {"Table 4.20, page 83"}
        </strong>
        {" for non-teaching staff. These are the 2024–25 figures; a newer 2025–26 report is available."}
      </p>
      <p>
        <a className="source-link" href="https://dashboard.udiseplus.gov.in/report-new-v.6-demo2025/static/media/UDISE%2B2024_25_Booklet_existing.118ba29d4773e6372f72.pdf" target="_blank" rel="noopener noreferrer">
          {"Read the official 2024–25 report ↗"}
        </a>
      </p>
      <form method="dialog">
        <button className="action hand-outline" type="submit">
          <ButtonOutline />
          {"Back to the numbers"}
        </button>
      </form>
    </dialog>
  );
}
