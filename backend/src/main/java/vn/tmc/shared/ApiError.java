package vn.tmc.shared;

import java.util.Map;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

public class ApiError extends RuntimeException {
    final int status;
    public ApiError(int status, String code) { super(code); this.status = status; }

    @RestControllerAdvice
    static class Advice {
        @ExceptionHandler(ApiError.class)
        ResponseEntity<Map<String, String>> domain(ApiError error) {
            return ResponseEntity.status(error.status).body(Map.of("error", error.getMessage()));
        }

        @ExceptionHandler({HttpMessageNotReadableException.class, IllegalArgumentException.class})
        ResponseEntity<Map<String, String>> input(Exception error) {
            return ResponseEntity.unprocessableEntity().body(Map.of("error", "INVALID_INPUT"));
        }

        @ExceptionHandler(DataAccessException.class)
        ResponseEntity<Map<String, String>> database(DataAccessException error) {
            return ResponseEntity.status(503).body(Map.of("error", "STORAGE_UNAVAILABLE"));
        }
    }
}
