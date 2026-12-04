export class Utils {
    /**
     * Fetches a file over HTTP and passes its text to onSuccess,
     * or an error description to onError. Used by the demo to load
     * model files referenced via URL query parameters.
     */
    static downloadFile(downloadUrl: any, onSuccess: any, onError: any) {
        if (downloadUrl) {
            const xhr = new XMLHttpRequest();
            xhr.open("GET", downloadUrl);
            xhr.onload = function () {
                if (xhr.status === 200) {
                    onSuccess(xhr.responseText);
                } else {
                    onError(xhr.status + " " + xhr.statusText);
                }
            };
            xhr.onerror = function (e) {
                console.log(e);
                onError(e);
            };
            xhr.send();
        }
    }

    /**
     * Parses window.location.search into a plain object, decoding
     * URL-encoded values (treating '+' as a space). Used by the demo
     * to read model-selection and other options from the URL.
     */
    static getQueryParams() {
        const query = window.location.search.substring(1);
        if (query === "") return {};
        const pairs = query.split("&");
        const result: any = {};
        // keys were never decoded (only values were), so a %-encoded key never
        // matched its lookup; a malformed %-sequence keeps the raw text
        // instead of throwing out of the parse
        const decode = (s: string) => {
            try {
                return decodeURIComponent(s.replace(/\+/g, " "));
            } catch {
                return s;
            }
        };
        for (let i = 0; i < pairs.length; ++i) {
            const p = pairs[i].split("=", 2);
            const key = decode(p[0]);
            if (p.length === 1) result[key] = "";
            else result[key] = decode(p[1]);
        }
        return result;
    }
}
