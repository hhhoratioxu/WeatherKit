import { Console, done } from "@nsnanocat/util";
import { Response } from "./process/Response.dev.mjs";

/***************** Processing *****************/
let outgoingResponse = $response;
!(async () => {
    outgoingResponse = await Response($request, $response);
})()
    .catch(e => Console.error(e))
    .finally(() => done(outgoingResponse));
