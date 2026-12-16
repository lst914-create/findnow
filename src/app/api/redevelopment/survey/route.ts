import { createHash } from "node:crypto";
import { surveyRoot, survey, type SurveyJob } from "@/lib/renewalSurvey";
import { getR2JsonObject, putR2JsonObject } from "@/lib/r2TransactionArchive";

export const maxDuration=120;
// Only an existing R2 writer can issue the short-lived job ticket.
export async function POST(req:Request){
  const token=req.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!token)return new Response(null,{status:401});
  const file=surveyRoot+"job.json.gz";
  const job=await getR2JsonObject<SurveyJob|null>(file,null);
  if(!job||job.expires<Date.now()||job.digest!==createHash("sha256").update(token).digest("hex"))
    return new Response(null,{status:403});
  await putR2JsonObject(file,{expires:0});
  const errors=await survey(job.addresses);
  return Response.json({errors},{status:errors.length?503:200});
}
