//! The shared HTTP client and the errors common to every service.

use std::time::Duration;

use reqwest::{redirect, Client, RequestBuilder, StatusCode};
use serde_json::Value;

use crate::error::{AppError, Result};

pub fn client() -> Client {
    Client::builder()
        .user_agent(concat!("OpenNiche/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        // A redirect could carry a key to another server.
        .redirect(redirect::Policy::none())
        .build()
        .expect("the HTTP client has a fixed, valid setup")
}

pub struct Response {
    pub status: StatusCode,
    /// `Null` when the body is not JSON.
    pub body: Value,
}

/// Sends a request. Errors never include the address, because it could hold
/// private data.
pub async fn send(request: RequestBuilder) -> Result<Response> {
    let response = request.send().await.map_err(|error| failure(&error))?;
    let status = response.status();
    let bytes = response.bytes().await.map_err(|error| failure(&error))?;
    Ok(Response {
        status,
        body: serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    })
}

fn failure(error: &reqwest::Error) -> AppError {
    // A connection that never opened is reported as "offline", even when it
    // timed out: the request did not reach the server.
    if error.is_connect() {
        retryable("offline", "could not connect")
    } else if error.is_timeout() {
        retryable("timeout", "no answer in time")
    } else {
        retryable("offline_midway", "the connection broke")
    }
}

pub fn retryable(code: &'static str, message: impl Into<String>) -> AppError {
    AppError {
        retryable: true,
        ..AppError::new(code, message)
    }
}
